use hanabi_engine::{add_variant, find_variant_by_recipe, get_variant_by_id, variant_from_recipe};

#[path = "support/test_variants.rs"]
#[expect(dead_code, reason = "Each test uses only some of the helpers.")]
mod test_variants;

#[test]
fn reordered_suits_are_distinct_variants() {
    let original = test_variants::variant("r-y-g-b-p");
    let reordered = "y-r-g-b-p";
    assert!(find_variant_by_recipe(reordered).unwrap().is_none());
    assert_ne!(
        hanabi_engine::recipe_name(&original.recipe).unwrap(),
        hanabi_engine::recipe_name(reordered).unwrap()
    );
}

#[test]
fn an_added_variant_is_found_by_its_id_and_by_its_suits() {
    let recipe = "r-y-g-b-bk-ra_1pi_hole";
    assert!(find_variant_by_recipe(recipe).unwrap().is_none());
    let name = hanabi_engine::recipe_name(recipe).unwrap();
    let added = add_variant(variant_from_recipe(recipe, 30_000, &name).unwrap()).unwrap();
    assert_eq!(get_variant_by_id(30_000).unwrap().name, name);
    assert_eq!(
        find_variant_by_recipe(recipe).unwrap().unwrap().id,
        added.id
    );

    // The identical ordered recipe cannot take another ID.
    assert!(add_variant(variant_from_recipe(recipe, 30_002, "Duplicate").unwrap()).is_err());
    assert_eq!(add_variant(added.clone()).unwrap().id, added.id);

    // Another order is a separate variant.
    let reordered = variant_from_recipe("bk-ra-r-y-g-b_1pi_hole", 30_001, "Other").unwrap();
    assert_eq!(add_variant(reordered).unwrap().id, 30_001);
    assert_eq!(get_variant_by_id(30_001).unwrap().name, "Other");
}

#[test]
fn the_default_variant_is_the_one_that_the_protocol_names() {
    let variant = get_variant_by_id(hanabi_protocol::DEFAULT_VARIANT_ID.get()).unwrap();
    assert_eq!(variant.name, hanabi_protocol::DEFAULT_VARIANT_NAME);
    assert_eq!(variant.recipe, hanabi_protocol::DEFAULT_VARIANT_RECIPE);
}

#[test]
fn a_canonical_recipe_puts_normal_then_shared_color_then_special_then_dark_suits() {
    for (recipe, canonical) in [
        ("bk-tomato-r", "r-tomato-bk"),
        ("ra.dark-wh.rev-y-r_1pi", "r-y-wh.rev-ra.dark_1pi"),
        ("whpi-r-g-wh-sky-navy", "r-g-navy-sky-wh-whpi"),
    ] {
        assert_eq!(hanabi_engine::canonical_recipe(recipe).unwrap(), canonical);
    }
}

#[test]
fn the_clue_colors_come_in_the_order_of_the_colors_not_of_the_suits() {
    // Peach is red and yellow, and Cardinal is red and purple.
    let variant =
        variant_from_recipe("peach-cardinal-lime-cyan-indigo", 30_001, "Dual-Color").unwrap();
    assert_eq!(
        variant.clue_colors,
        ["Red", "Yellow", "Green", "Blue", "Purple"]
    );
}

#[test]
fn rejects_repeated_base_suits_with_different_flags() {
    for recipe in ["r-y-r", "r-y-r.rev", "r-y-r.dark", "r-y-ra-ra.dark.rev.inv"] {
        assert!(variant_from_recipe(recipe, 0, recipe).is_err(), "{recipe}");
    }
}
