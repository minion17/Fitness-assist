"""The release snapshot contract can also be exercised without a running DB."""
import copy
import json
import unittest
from pathlib import Path

from backend.core.meal_snapshot import validate_catalog_snapshot


class SnapshotContract(unittest.TestCase):
    def setUp(self):
        self.body = json.loads((Path(__file__).parent / "fixtures/meal_catalog_snapshots_v1.json").read_text())[0]

    def legacy(self):
        body = copy.deepcopy(self.body)
        body["plan"].pop("quality")
        body["plan"].pop("catalogVersion")
        body["input"].pop("targetMode", None)
        return body

    def test_versioned_snapshot_requires_quality(self):
        self.body["plan"].pop("quality")
        with self.assertRaises(ValueError):
            validate_catalog_snapshot(self.body["plan"], self.body["input"])

    def test_new_unversioned_writes_and_downgrade_are_rejected(self):
        from backend.core.meal_snapshot import validated_write_snapshot
        body = self.legacy()
        for previous in (None, self.body):
            with self.subTest(previous=bool(previous)), self.assertRaises(ValueError):
                validated_write_snapshot(body, previous)

    def test_existing_unversioned_snapshot_can_be_repeated_unchanged(self):
        from backend.core.meal_snapshot import validated_write_snapshot
        body = self.legacy()
        previous = {**body, "_tracking": {"start": "2026-12-01", "logs": {}}}
        accepted = validated_write_snapshot(copy.deepcopy(body), previous)
        self.assertEqual(accepted, body)
        self.assertIs(accepted["plan"], previous["plan"])

    def test_existing_legacy_plan_cannot_be_modified(self):
        from backend.core.meal_snapshot import validated_write_snapshot
        previous = self.legacy()
        candidate = copy.deepcopy(previous)
        candidate["plan"]["basketCostRub"] -= 1
        with self.assertRaises(ValueError):
            validated_write_snapshot(candidate, previous)
        candidate = copy.deepcopy(previous)
        candidate["input"]["allergies"] = "глютен"
        with self.assertRaises(ValueError):
            validated_write_snapshot(candidate, previous)

    def test_real_generated_snapshot_accepted(self):
        from backend.core.meal_snapshot import validated_write_snapshot
        self.assertEqual(validated_write_snapshot(self.body), self.body)


class RecipeMetadataContract(unittest.TestCase):
    def setUp(self):
        self.cases=json.loads((Path(__file__).parent / "fixtures/meal_catalog_snapshots_v1.json").read_text())

    def test_reject_forged_recipe_name_id_or_minutes(self):
        for key,value in (("id","made-up"),("name","Несуществующее блюдо"),("minutes",1)):
            case=copy.deepcopy(self.cases[0])
            case["plan"]["days"][0]["meals"][0][key]=value
            with self.subTest(key=key),self.assertRaises(ValueError):
                validate_catalog_snapshot(case["plan"],case["input"])

    def test_respect_quick_and_appliance_preferences_even_with_valid_nutrients(self):
        case=copy.deepcopy(self.cases[0])
        case["input"]["kitchen"]=[]
        with self.assertRaises(ValueError):
            validate_catalog_snapshot(case["plan"],case["input"])
        case=copy.deepcopy(self.cases[2])
        case["input"]["quick"]=True
        with self.assertRaises(ValueError):
            validate_catalog_snapshot(case["plan"],case["input"])

    def test_reject_disliked_recipe_id(self):
        case=copy.deepcopy(self.cases[0])
        case["input"]["dislikedRecipeIds"]=[case["plan"]["days"][0]["meals"][0]["id"]]
        with self.assertRaises(ValueError):
            validate_catalog_snapshot(case["plan"],case["input"])


    def test_real_swap_lock_and_retime_snapshots(self):
        cases=json.loads((Path(__file__).parent / "fixtures/meal_recipe_mutations.json").read_text())
        self.assertEqual(len(cases),4)
        for case in cases:
            validate_catalog_snapshot(case["plan"],case["input"])

    def test_exact_previous_instruction_hashes_are_compatible_but_not_forged_edits(self):
        from hashlib import sha256
        from backend.core.meal_snapshot import _previous_instruction_hashes, _recipe_contract
        previous = _previous_instruction_hashes()
        current = _recipe_contract()["recipes"]
        changed = []
        for case in self.cases:
            for day in case["plan"]["days"]:
                for meal in day["meals"]:
                    rid = meal["id"]
                    h = sha256(meal["instructions"].encode()).hexdigest()
                    if h != current[rid]["instructionsHash"]:
                        self.assertIn(h, previous[rid])
                        changed.append((case, rid))
            validate_catalog_snapshot(case["plan"], case["input"])
        self.assertTrue(changed)
        case, rid = changed[0]
        candidate = copy.deepcopy(case)
        meal = next(m for day in candidate["plan"]["days"] for m in day["meals"] if m["id"] == rid)
        meal["instructions"] += "!"
        with self.assertRaises(ValueError):
            validate_catalog_snapshot(candidate["plan"], candidate["input"])

    def test_reject_false_instructions_and_pack_metadata(self):
        case=copy.deepcopy(self.cases[0])
        case["plan"]["days"][0]["meals"][0]["instructions"]="Другая инструкция"
        with self.assertRaises(ValueError):
            validate_catalog_snapshot(case["plan"],case["input"])
        case=copy.deepcopy(self.cases[0])
        case["plan"]["shopping"][0]["weightVerified"]=True
        with self.assertRaises(ValueError):
            validate_catalog_snapshot(case["plan"],case["input"])

if __name__ == "__main__":
    unittest.main()
