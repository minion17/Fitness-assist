"""Known original home templates accidentally required weights; preserve program/day IDs."""
LEGACY_HOME = {'Домашняя тренировка (без инвентаря)': [{'day_name': 'День 1: Верх тела + Кор',
                                          'day_order': 1,
                                          'exercises': [{'name': 'Отжимания от пола',
                                                         'sets': 3,
                                                         'reps': 'Max',
                                                         'rest_seconds': 60,
                                                         'notes': 'Строгая техника, тело прямое'},
                                                        {'name': 'Планка',
                                                         'sets': 3,
                                                         'reps': '60 сек',
                                                         'rest_seconds': 60,
                                                         'notes': 'Пресс напряжён'},
                                                        {'name': 'Скручивания на полу',
                                                         'sets': 3,
                                                         'reps': '20',
                                                         'rest_seconds': 60,
                                                         'notes': 'Отрыв только лопаток'}]},
                                         {'day_name': 'День 2: Низ тела + Кардио',
                                          'day_order': 2,
                                          'exercises': [{'name': 'Приседания со штангой',
                                                         'sets': 3,
                                                         'reps': '20',
                                                         'rest_seconds': 60,
                                                         'notes': 'Выполнять без веса (воздушные приседания)'},
                                                        {'name': 'Выпады с гантелями',
                                                         'sets': 3,
                                                         'reps': '12 на ногу',
                                                         'rest_seconds': 60,
                                                         'notes': 'Можно выполнять без гантелей'},
                                                        {'name': 'Берпи',
                                                         'sets': 3,
                                                         'reps': '10-15',
                                                         'rest_seconds': 90,
                                                         'notes': 'Максимальный темп'}]}],
 'Дом · без оборудования': [{'day_name': 'Тренировка А',
                             'day_order': 1,
                             'exercises': [{'name': 'Приседания с собственным весом',
                                            'sets': 3,
                                            'reps': '8-15',
                                            'rest_seconds': 75},
                                           {'name': 'Отжимания руками от опоры',
                                            'sets': 3,
                                            'reps': '6-12',
                                            'rest_seconds': 90,
                                            'notes': 'Чем выше устойчивая опора, тем легче.'},
                                           {'name': 'Ягодичный мост', 'sets': 3, 'reps': '10-15', 'rest_seconds': 75},
                                           {'name': 'Супермен',
                                            'sets': 2,
                                            'reps': '8-12',
                                            'rest_seconds': 60,
                                            'notes': 'Поднимай руки и ноги в комфортной амплитуде, без рывков.'},
                                           {'name': 'Мёртвый жук',
                                            'sets': 2,
                                            'reps': '8-10',
                                            'rest_seconds': 60,
                                            'notes': 'На каждую сторону.'}]},
                            {'day_name': 'Тренировка Б',
                             'day_order': 2,
                             'exercises': [{'name': 'Выпады шагом с собственным весом',
                                            'sets': 2,
                                            'reps': '8-12',
                                            'rest_seconds': 75,
                                            'notes': 'На каждую ногу. Можно держаться за устойчивую опору.'},
                                           {'name': 'Отжимания от пола',
                                            'sets': 3,
                                            'reps': '6-12',
                                            'rest_seconds': 90,
                                            'notes': 'При необходимости выполняй отжимания от устойчивой опоры.'},
                                           {'name': 'Ягодичный мост', 'sets': 3, 'reps': '10-15', 'rest_seconds': 75},
                                           {'name': 'Супермен',
                                            'sets': 2,
                                            'reps': '8-12',
                                            'rest_seconds': 60,
                                            'notes': 'Поднимай руки и ноги в комфортной амплитуде, без рывков.'},
                                           {'name': 'Планка',
                                            'sets': 2,
                                            'reps': '20-40',
                                            'rest_seconds': 60,
                                            'notes': 'Секунды.',
                                            'unit': 'seconds'}]}]}

def is_original_home(program, exercise_ids):
    expected = LEGACY_HOME.get(program.name)
    if expected is None or len(program.days) != len(expected):
        return False
    for day, old in zip(program.days, expected):
        if day.day_name != old['day_name'] or len(day.items) != len(old['exercises']):
            return False
        for item, e in zip(day.items, old['exercises']):
            if (item.exercise_id, item.sets, str(item.reps), item.rest_seconds, item.notes, item.unit, item.superset) != (exercise_ids.get(e['name']), e['sets'], str(e['reps']), e['rest_seconds'], e.get('notes'), e.get('unit', 'reps'), e.get('superset')):
                return False
    return True


def matches_stock_revision(program, old, exercise_ids):
    """Only update a byte-for-byte equivalent prescription, never user edits."""
    if program.owner_user_id is not None or any(getattr(program, field, None) is not None
            for field in ("cycle_weeks", "training_schedule", "strength_target", "training_context")):
        return False
    for field in ("name", "goal", "level", "days_per_week", "description"):
        if getattr(program, field) != old.get(field):
            return False
    if len(program.days) != len(old["days"]):
        return False
    for index, (day, ref) in enumerate(zip(program.days, old["days"]), 1):
        if (day.day_name, day.day_order, len(day.items)) != (
                ref["day_name"], ref.get("day_order", index), len(ref["exercises"])):
            return False
        for pos, (item, x) in enumerate(zip(day.items, ref["exercises"]), 1):
            expected_id = exercise_ids.get(x["name"])
            if expected_id is None or (item.exercise_id, item.sets, str(item.reps), item.rest_seconds,
                    item.notes, item.unit, item.superset, item.position, item.planned_weights, item.load_step_kg) != (
                    expected_id, x["sets"], str(x["reps"]), x["rest_seconds"],
                    x.get("notes"), x.get("unit", "reps"), x.get("superset"), pos, None, None):
                return False
    return True
