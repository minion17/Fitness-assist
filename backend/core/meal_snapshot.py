"""Independent recomputation of versioned meal-plan snapshots.

The current mini-app generates candidate recipes client-side. This gate checks
numerical facts from a shared immutable catalog before accepting new versioned
plans. It is not a medical validator or an online price/availability quote.
Old, non-versioned snapshots retain the separate legacy schema checks.
"""
from functools import lru_cache
import json
import re
from math import ceil, floor, isfinite
from pathlib import Path

CONTENT = Path(__file__).resolve().parents[2] / "content"
NUTRIENTS = ("kcal", "protein_g", "fat_g", "carbs_g")


@lru_cache(maxsize=1)
def _catalog():
    core = json.loads((CONTENT / "recipes" / "meal_catalog_core.json").read_text())
    return core



def _number(value):
    return type(value) in (float,int) and isfinite(value)


def _same(got, expected, tolerance=.00001):
    return _number(got) and abs(got-expected) <= tolerance


def _round(value):
    return floor(value + .5)


def _rub(value):
    return _round(value*100)/100


def _assert(condition):
    if not condition:
        raise ValueError("Meal snapshot differs from the reference catalog")


def validate_catalog_snapshot(plan, inputs):
    """Raise ValueError for mismatching declared version, nutrients or purchase arithmetic."""
    core = _catalog()
    _assert(plan.get("catalogVersion")==core["version"])
    _assert(plan.get("costBasis")=="whole-pack")
    days = plan["days"]
    _assert(type(inputs.get("days")) is int and inputs["days"] in (1,3,7,14) and len(days)==inputs["days"])
    shop=inputs.get("shop","magnit")
    _assert(shop in ("magnit","auchan","vkusvill"))
    _assert(inputs.get("targetSex") in (None,"male","female"))
    _assert(inputs.get("targetGoal") in (None,"weight_loss","fat_loss","maintenance","muscle_gain","mass_gain"))
    _assert(inputs.get("targetMode") in (None,"profile","manual"))
    floor_kcal=1500 if inputs.get("targetSex")=="male" else 1200
    calories=inputs.get("calories")
    _assert(_number(calories) and floor_kcal<=calories<=6000)
    input_macros=inputs.get("macros")
    if input_macros is not None:
        _assert(isinstance(input_macros,dict) and set(input_macros)==set(NUTRIENTS[1:]) and all(_number(v) and v>0 for v in input_macros.values()))
        _assert(abs(4*input_macros["protein_g"]+9*input_macros["fat_g"]+4*input_macros["carbs_g"]-calories)<=calories*.15)
    selected=inputs.get("selectedMeals",["breakfast","lunch","dinner"])
    allowed_slots={"breakfast","lunch","snack","dinner"}
    _assert(isinstance(selected,list) and selected and all(slot in allowed_slots for slot in selected) and len(selected)==len(set(selected)))
    required=set(selected)
    allow_auto_snack=bool(inputs.get("proteinSnacks")) or ({"breakfast","lunch","dinner"}<=required and calories>=2400)
    day_factors=inputs.get("dayFactors")
    if day_factors is not None:
        _assert(isinstance(day_factors,list) and len(day_factors)==len(days) and all(_number(v) and .9<=v<=1.1 and calories*v>=floor_kcal-1e-8 for v in day_factors))
    shifts=inputs.get("dayCarbShifts")
    if shifts is not None:
        macros=inputs.get("macros",{})
        _assert(isinstance(shifts,list) and len(shifts)==len(days) and isinstance(macros,dict) and _number(macros.get("carbs_g")) and all(_number(v) and abs(v)<=300 and macros["carbs_g"]+v>0 and calories+4*v>=floor_kcal for v in shifts))
    persons=inputs.get("persons",1); children=inputs.get("children",0)
    _assert(type(persons) is int and 1<=persons<=10 and type(children) is int and 0<=children<persons)
    shared=inputs.get("sharedMeals",[])
    _assert(isinstance(shared,list) and all(slot in ("breakfast","lunch","snack","dinner") for slot in shared))
    if "persons" in plan:_assert(plan["persons"]==persons)
    if "sharedMeals" in plan:_assert(plan["sharedMeals"]==shared)

    def pack(product_id):
        return core["shopPrices"].get(shop,{}).get(product_id,core["prices"].get(product_id))
    def purchase(product_id,grams):
        raw_id, factor=core["buy"].get(product_id,(product_id,1))
        return raw_id, grams*factor

    dietary=inputs.get("dietary","omnivore")
    diets={"omnivore":set(),"pescatarian":{"meat","animalCollagen","gelatin"},"vegetarian":{"meat","fish","shellfish","animalCollagen","gelatin"},"vegan":{"meat","fish","shellfish","dairy","egg","honey","animalCollagen","gelatin"}}
    _assert(dietary in diets)
    excluded=diets[dietary]|{"liver"}
    if dietary!="vegan":excluded|={"proteinPowder"}
    def read_tags(value, strict):
        _assert(isinstance(value,str))
        normalized=value.strip().lower().replace("ё","е")
        if normalized in ("","нет","нет аллергии","нет аллергий","нет ограничений","ничего","отсутствует","отсутствуют"):
            return set(),False
        tags=set();has_absent=False
        for word in re.split(r"[\s,;.():/!—-]+",normalized):
            if not word or word in ("на","и","или","не","ем","без","аллергия","аллергии","продукты","продуктов","филе","сушеное","замороженная","хлопья"):
                continue
            matches={tag for tag,pattern in core["restrictions"]["terms"].items() if re.fullmatch(pattern,word)}
            for pid,(name,product_tags) in core["names"].items():
                if word in (pid.lower(),name.lower().replace("ё","е")):matches.add(pid)
                matches.update(tag for tag in product_tags if word==tag.lower())
            if not matches:
                if re.fullmatch(core["restrictions"]["absent"],word):has_absent=True
                elif strict:raise ValueError("unrecognized restriction")
            tags.update(matches)
        return tags,has_absent
    allergies,absent=read_tags(inputs.get("allergies",""),True)
    disliked,_=read_tags(inputs.get("disliked",""),False)
    excluded|=allergies|disliked
    if allergies or absent:excluded|={"labelCheck"}
    weights={}
    portion_cost=0.
    day_sums=[]
    slots_for_plan=None
    for index,day in enumerate(days,1):
        _assert(type(day.get("day")) is int and day["day"]==index and isinstance(day.get("totals"),dict))
        actual_slots={meal["meal"] for meal in day["meals"]}
        _assert(required<=actual_slots and actual_slots<=required|({"snack"} if allow_auto_snack else set()))
        if slots_for_plan is None:slots_for_plan=actual_slots
        else:_assert(actual_slots==slots_for_plan)
        daily=dict.fromkeys(NUTRIENTS,0.)
        for meal in day["meals"]:
            portions=1 if meal["meal"] not in shared else _round((persons-children+children*.6)*10)/10
            _assert(_same(meal.get("portions"),portions))
            if children and meal["meal"] in shared:_assert(meal.get("children")==children)
            totals=dict.fromkeys(NUTRIENTS,0.)
            cost=0.
            ingredient_ids=set()
            for ingredient in meal["ingredients"]:
                pid=ingredient.get("productId")
                _assert(isinstance(pid,str) and pid in core["names"] and pid not in ingredient_ids)
                ingredient_ids.add(pid)
                name,tags=core["names"][pid]; grams=ingredient["grams"]
                _assert(pid not in excluded and not excluded.intersection(tags))
                _assert(ingredient.get("product")==name and _number(grams) and grams>0 and grams==int(grams))
                product=core["nutrients"][pid]
                for k in NUTRIENTS:totals[k]+=product[k]*grams/100
                raw_id, raw_grams=purchase(pid, grams)
                pack_grams,price=pack(raw_id)
                cost+=raw_grams/pack_grams*price
                weights[raw_id]=weights.get(raw_id,0.)+raw_grams*portions
            _assert(all(_same(meal["nutrition"].get(k),_round(v)) for k,v in totals.items()))
            for k,v in totals.items():daily[k]+=_round(v)
            meal_cost=_rub(cost)
            _assert(_same(meal.get("costRub"),meal_cost,.0100001))
            portion_cost+=meal["costRub"]*portions
        _assert(all(_same(day["totals"].get(k),v) for k,v in daily.items()))
        day_sums.append(daily)

    seen=set(); basket=0.
    for item in plan["shopping"]:
        pid=item.get("productId")
        _assert(isinstance(pid,str) and pid in weights and pid not in seen)
        seen.add(pid)
        grams=ceil(weights[pid]-1e-9)
        pack_grams, price=pack(pid)
        packs=ceil(grams/pack_grams)
        _assert(_same(item["grams"],grams) and _same(item.get("packGrams"),pack_grams) and _same(item.get("packs"),packs))
        _assert(_same(item.get("costRub"),_rub(packs*price),.0100001))
        basket+=_rub(packs*price)
    _assert(seen==set(weights))
    _assert(_same(plan.get("basketCostRub"),_rub(basket),.0100001))
    _assert(_same(plan.get("portionCostRub"),_rub(portion_cost),.0100001))
    budget=inputs.get("budget")
    if budget is None:_assert(plan.get("budgetRub") is None)
    else:
        _assert(_number(budget) and budget>=0 and _same(plan.get("budgetRub"),_rub(budget*len(days)/7),.0100001))

    if "quality" in plan:
        # Numerical target status is checked independently; it is not a
        # certificate of micronutrient sufficiency, optimality or medical safety.
        snack=(.22 if calories>=3000 else .17 if calories>=2600 else .12) if "snack" in slots_for_plan else 0
        fractions={"breakfast":.30*(1-snack),"lunch":.38*(1-snack),"dinner":.32*(1-snack),"snack":snack}
        share=sum(fractions[slot] for slot in ("breakfast","lunch","snack","dinner") if slot in slots_for_plan)
        macros=inputs.get("macros") or {"protein_g":calories*.20/4,"fat_g":calories*.30/9,"carbs_g":calories*.50/4}
        _assert(isinstance(macros,dict) and all(_number(macros.get(k)) and macros[k]>0 for k in NUTRIENTS[1:]))
        _assert(abs(4*macros["protein_g"]+9*macros["fat_g"]+4*macros["carbs_g"]-calories)<=calories*.15)
        base={"kcal":calories,**macros}
        targets=[]
        for i in range(len(days)):
            if shifts is not None:
                day={**base,"kcal":calories+4*shifts[i],"carbs_g":macros["carbs_g"]+shifts[i]}
            else:
                factor=day_factors[i] if day_factors is not None else 1
                day={k:base[k]*factor for k in NUTRIENTS}
            targets.append({k:day[k]*share for k in NUTRIENTS})
        energy=sum(abs(actual["kcal"]-want["kcal"])>want["kcal"]*.10 for actual,want in zip(day_sums,targets))
        macro_days=sum(any(abs(actual[k]-want[k])>want[k]*.25 for k in NUTRIENTS[1:]) for actual,want in zip(day_sums,targets))
        avg=sum(abs(sum(d[k] for d in day_sums)/sum(d[k] for d in targets)-1)>.15 for k in NUTRIENTS[1:])
        budget_status="not_set" if budget is None else "estimated_over" if plan["basketCostRub"]>plan["budgetRub"] else "estimated_within"
        expected={"status":"best_effort" if energy or macro_days or avg or budget_status=="estimated_over" else "within_targets",
                  "energyDays":energy,"macroDays":macro_days,"averageMacroMisses":avg,"budget":budget_status}
        _assert(isinstance(plan["quality"],dict) and all(type(plan["quality"].get(k)) is int for k in ("energyDays","macroDays","averageMacroMisses")) and plan["quality"]==expected)
