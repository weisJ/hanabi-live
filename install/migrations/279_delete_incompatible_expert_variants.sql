-- requires-stop
-- downtime-minutes: 1
-- Expert variants now derive available clues from cards with positive copy counts. Remove stored
-- variants whose independent clue palettes would change under that rule. A saved game or a live
-- game must not lose its variant, so refuse that case without changing anything.

CREATE FUNCTION pg_temp.incompatible_expert(recipe text) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    rules jsonb;
    colors jsonb;
    ranks jsonb;
BEGIN
    IF recipe IS NULL OR position('~' IN recipe) = 0 THEN
        RETURN false;
    END IF;
    BEGIN
        rules := convert_from(decode(split_part(recipe, '~', 2), 'hex'), 'UTF8')::jsonb;
        SELECT coalesce(jsonb_agg(color ORDER BY color COLLATE "C"), '[]'::jsonb)
        INTO colors
        FROM (
            SELECT DISTINCT color
            FROM jsonb_array_elements(rules->'suits') AS s(suit)
            CROSS JOIN LATERAL jsonb_array_elements(suit->'cards') AS c(card)
            CROSS JOIN LATERAL jsonb_array_elements_text(card->'clueColors') AS v(color)
            WHERE (card->>'copies')::integer > 0
        ) used_colors;
        SELECT coalesce(jsonb_agg(rank ORDER BY rank), '[]'::jsonb)
        INTO ranks
        FROM (
            SELECT DISTINCT value::integer AS rank
            FROM jsonb_array_elements(rules->'suits') AS s(suit)
            CROSS JOIN LATERAL jsonb_array_elements(suit->'cards') AS c(card)
            CROSS JOIN LATERAL jsonb_array_elements_text(card->'clueRanks') AS v(value)
            WHERE (card->>'copies')::integer > 0
        ) used_ranks;
        RETURN rules->'clueColors' IS DISTINCT FROM colors
            OR rules->'clueRanks' IS DISTINCT FROM ranks;
    EXCEPTION WHEN data_exception THEN
        RETURN true;
    END;
END $$;

CREATE TEMPORARY TABLE incompatible_expert_variants ON COMMIT DROP AS
SELECT id FROM variants WHERE pg_temp.incompatible_expert(recipe);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM games g JOIN incompatible_expert_variants v ON v.id = g.variant_id
    ) THEN
        RAISE EXCEPTION 'Cannot delete an incompatible expert variant that has saved games.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM live_tables t
        JOIN incompatible_expert_variants v
            ON v.id = (t.payload::jsonb #>> '{options,variantId}')::integer
        WHERE t.payload IS NOT NULL AND t.payload::jsonb #>> '{phase,phase}' IS DISTINCT FROM 'pregame'
    ) THEN
        RAISE EXCEPTION 'Cannot delete an incompatible expert variant that has a live game or replay.';
    END IF;
END $$;

UPDATE live_tables t
SET payload = jsonb_set(t.payload::jsonb, '{options,variantId}', '0'::jsonb)::text
FROM incompatible_expert_variants v
WHERE t.payload IS NOT NULL
    AND v.id = (t.payload::jsonb #>> '{options,variantId}')::integer;

DELETE FROM variants v USING incompatible_expert_variants old WHERE v.id = old.id;

/* The server writes user settings, so update them last. */
UPDATE users
SET settings = jsonb_set(settings, '{createTable,options,variantRecipe}', '"r-y-g-b-p"'::jsonb)
WHERE pg_temp.incompatible_expert(settings #>> '{createTable,options,variantRecipe}');
