"""«Для тебя» under the ready answers: the same question answered with the person's own numbers — the questionnaire, the diary,
weigh-ins, workouts, sleep. No AI: each question has a small function here, by its id in content/faq/faq.json.
A function returns None when there is nothing personal to say; numbers about calories and weight are not shown to minors."""
import logging
from collections.abc import Callable
from datetime import date, timedelta
from statistics import mean

from sqlalchemy import select

from backend.api.daily import MAX_FREEZES, streak_state, water_goal
from backend.api.energy import FULL_DAY, REVIEW_DAYS, REVIEW_WEIGHINS, measure, formula_norm, slope
from backend.database.food_diary_review import reviews
from backend.api.stats import daily_series, for_day, targets
from backend.core import clock
from backend.core.clock import local_start
from backend.core.nutrition import ACTIVITY, GOAL_RU, OLD_GOALS, WEEKLY_RATE, maintenance
from backend.database.food_history import nutrient_col
from backend.database.models import BodyMeasurement, DailyCheckin, Exercise, FoodLog, Product, Profile, User, WorkoutLog, WorkoutSet

log = logging.getLogger("faq")
WINDOW = 28
WEEKDAYS = ("понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье")
MONTHS = ("января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря")
KCAL_PER_KG = 7700


def n(x: float) -> str:
    return f"{round(x):,}".replace(",", " ")


def tens(x: float) -> str:
    return n(round(x / 10) * 10)


def dec(x: float, digits: int = 1) -> str:
    return f"{x:.{digits}f}".rstrip("0").rstrip(".").replace(".", ",") if digits else n(x)


def signed(x: float) -> str:
    return ("+" if x > 0 else "−" if x < 0 else "") + dec(abs(x))


def many(k: int, one: str, few: str, lots: str) -> str:
    word = lots if k % 100 in (11, 12, 13, 14) else one if k % 10 == 1 else few if k % 10 in (2, 3, 4) else lots
    return f"{k} {word}"


def day(d: date) -> str:
    return f"{d.day} {MONTHS[d.month - 1]}"


def workouts(k: int) -> str:
    return many(k, "тренировка", "тренировки", "тренировок")


class Person:
    """Everything the lines need, read once."""

    def __init__(self, p: Profile, **data):
        self.p, self.today = p, clock.today()
        self.__dict__.update(data)
        self.goal = OLD_GOALS.get(p.goal, p.goal)
        self.lose, self.gain = WEEKLY_RATE[self.goal] < 0, WEEKLY_RATE[self.goal] > 0
        self.minor = self.today.year - p.birth_year <= 18
        self.weight = self.weighins[-1][1] if self.weighins else p.weight_kg
        self.full = [d for d in self.days[:-1] if d["date"] in self.confirmed_days]
        since = date.fromisoformat(self.days[0]["date"])
        points = [((d - since).days, kg) for d, kg in self.weighins]
        self.est = self.review_est
        self.trend = slope(points) * 7 if len(points) >= 3 and points[-1][0] - points[0][0] >= 7 else None  # kg a week
        self.burn = self.est["tdee"] if self.est else maintenance(p.sex, p.birth_year, p.height_cm, p.weight_kg, p.activity)
        self.norm = self.base["calories"]
        self.deficit = self.burn - self.norm if self.lose else 0
        self.eaten = self.days[-1]
        self.trained = sum(d["workouts"] for d in self.days)

    def g(self, m: str, f: str) -> str:
        return f if self.p.sex == "female" else m

    def pct(self, kcal: float) -> str:
        return f"{round(kcal / self.norm * 100)}%"

    def next_training(self) -> str | None:
        for i in range(1, 8):
            w = (self.today + timedelta(days=i)).weekday()
            if w in (self.p.training_days or []):
                return ("завтра, " if i == 1 else "") + WEEKDAYS[w]
        return None


async def load(session, user: User) -> Person | None:
    p = await session.get(Profile, user.id)
    if p is None:
        return None
    today = clock.today()
    since = today - timedelta(days=WINDOW - 1)
    days = await daily_series(session, user, since, today)
    body = list(await session.scalars(select(BodyMeasurement).where(BodyMeasurement.user_id == user.id)
                                      .order_by(BodyMeasurement.measured_on.desc()).limit(120)))[::-1]
    checkins = list(await session.scalars(select(DailyCheckin).where(DailyCheckin.user_id == user.id, DailyCheckin.day > today - timedelta(days=7))))
    last = await session.scalar(select(WorkoutLog).where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at.is_not(None))
                                .order_by(WorkoutLog.completed_at.desc()).limit(1))
    sets = (await session.execute(
        select(Exercise.name, WorkoutLog.completed_at, WorkoutSet.weight_kg, WorkoutSet.reps)
        .join(WorkoutSet, WorkoutSet.exercise_id == Exercise.id).join(WorkoutLog, WorkoutLog.id == WorkoutSet.workout_log_id)
        .where(WorkoutLog.user_id == user.id, WorkoutLog.completed_at >= local_start(today - timedelta(days=180)),
               WorkoutSet.weight_kg > 0, WorkoutSet.reps > 0))).all()
    food = (await session.execute(
        select(FoodLog.logged_at, FoodLog.amount_g, nutrient_col("kcal")).join(Product, Product.id == FoodLog.product_id)
        .where(FoodLog.user_id == user.id, FoodLog.logged_at >= local_start(today - timedelta(days=7)), FoodLog.logged_at < local_start(today)))).all()
    streak, _ = await streak_state(session, user, today)
    base = targets(p)
    reviewed = await reviews(session, user.id, since, today - timedelta(days=1))
    est, _, _, quality, _ = await measure(session, user, p)
    return Person(
        p, confirmed_days={d.isoformat() for d,v in reviewed.items() if v["complete"]},
        review_est=est if quality == "usable_for_review" else None, days=days, base=base, now=for_day(p, base, days[-1]["workouts"] > 0), checkins=checkins, streak=streak, freezes=user.streak_freezes,
        weighins=[(m.measured_on, m.weight_kg) for m in body if m.weight_kg is not None and since <= m.measured_on <= today],
        waists=[(m.measured_on, m.waist_cm) for m in body if m.waist_cm is not None],
        last=last.completed_at.astimezone(clock.tz()).date() if last else None,
        minutes=round((last.completed_at - last.started_at).total_seconds() / 60) if last else None,
        lifts=lifts([(name, at.astimezone(clock.tz()).date(), kg, reps) for name, at, kg, reps in sets]),
        food=[(at.astimezone(clock.tz()).hour, grams * kcal / 100) for at, grams, kcal in food])


def lifts(sets: list[tuple[str, date, float, int]]) -> dict[str, list[tuple[date, float, int]]]:
    """The best set of each day per exercise, by estimated one-rep maximum; the exercise trained most often first."""
    best: dict[str, dict[date, tuple[float, int]]] = {}
    for name, d, kg, reps in sets:
        cur = best.setdefault(name, {}).get(d)
        if cur is None or power(kg, reps) > power(*cur):
            best[name][d] = (kg, reps)
    return dict(sorted(((k, [(d, *v[d]) for d in sorted(v)]) for k, v in best.items()), key=lambda x: -len(x[1])))


def power(kg: float, reps: int) -> float:
    return kg * (1 + reps / 30)


def lift(u: Person, stuck: bool) -> str | None:
    """An exercise's best set about a month ago and now: one that grew, or (stuck) one that did not."""
    for name, rows in u.lifts.items():
        recent = [r for r in rows if r[0] > u.today - timedelta(days=42)]
        if len(recent) < 3 or (recent[-1][0] - recent[0][0]).days < 14:
            continue
        a, b = recent[0], recent[-1]
        grew = power(*b[1:]) > power(*a[1:]) * 1.02
        if grew != stuck:
            return f"«{name}»: {day(a[0])} {dec(a[1])} кг × {a[2]}, {day(b[0])} {dec(b[1])} кг × {b[2]}"
    return None


# ---- one function per question ----

def jump(u):
    if len(u.weighins) >= 2:
        (d0, a), (d1, b) = u.weighins[-2:]
        if b - a >= 0.3 and (d1 - d0).days <= 7:
            return (f"{day(d0)} было {dec(a)} кг, {day(d1)} стало {dec(b)} кг. Чтобы это был жир, за {many((d1 - d0).days, 'день', 'дня', 'дней')} "
                    f"нужно съесть на {tens((b - a) * KCAL_PER_KG)} ккал больше, чем тратишь, а весь твой расход около {tens(u.burn)} в день.")
    swing = f"При твоих {dec(u.weight)} кг качели до {dec(u.weight * .015)} кг за пару дней обычное дело."
    return swing + (f" Важнее линия: за 4 недели {signed(round(u.trend, 1))} кг в неделю." if u.trend is not None and abs(u.trend) >= .05 else "")


def waist(u):
    if len(u.waists) < 2:
        return "Замеров талии у тебя пока " + ("один." if u.waists else "нет.") + " Сделай замер сегодня и повтори через две недели: тогда я сравню."
    (d0, a), (d1, b) = next((w for w in u.waists if (u.waists[-1][0] - w[0]).days <= 90), u.waists[0]), u.waists[-1]
    if d0 == d1:
        d0, a = u.waists[-2]
    verdict = "Она уменьшается, план работает." if b < a else "Пока она не уменьшилась, поэтому смотри и на калории."
    return f"Твоя талия: {day(d0)} {dec(a)} см, {day(d1)} {dec(b)} см. {verdict}"


def gym_weight(u):
    text = f"За 4 недели у тебя {workouts(u.trained)}"
    if u.trend is not None:
        text += f", а вес идёт {signed(round(u.trend, 1))} кг в неделю" if abs(u.trend) >= .05 else ", а вес почти не меняется"
    if len(u.full) >= 5:
        text += f". Ешь в среднем {tens(mean(d['kcal'] for d in u.full))} ккал при норме {n(u.norm)}"
    return text + "."


def weekend(u):
    rest = [d["kcal"] for d in u.full if date.fromisoformat(d["date"]).weekday() >= 5]
    work = [d["kcal"] for d in u.full if date.fromisoformat(d["date"]).weekday() < 5]
    if len(rest) < 2 or len(work) < 3:
        return "Запиши полностью хотя бы два выходных и три будних дня, и я сравню, сколько ты ешь."
    diff = mean(rest) - mean(work)
    text = f"В выходные ты ешь в среднем {tens(mean(rest))} ккал, в будни {tens(mean(work))}."
    return text + (f" Разница {tens(diff)} ккал в день, она и видна в понедельник." if diff >= 150 else " Разницы почти нет, значит, понедельник это просто вода.")


def pace(u):
    if WEEKLY_RATE[u.goal] == 0:
        return f"Твоя цель сейчас поддержание, так что вес и должен стоять около {dec(u.weight)} кг."
    lo, hi = (.005, .01) if u.lose else (.0025, .005)
    text = f"Для твоих {dec(u.weight)} кг и цели «{GOAL_RU[u.goal]}» нормальный темп {dec(u.weight * lo)}–{dec(u.weight * hi)} кг в неделю."
    return text + (f" Сейчас у тебя {signed(round(u.trend, 1)) if abs(u.trend) >= .05 else 'около нуля'}." if u.trend is not None else " Взвесься ещё несколько раз, и я покажу твой.")


def intake(u):
    if not u.full:
        return f"Полностью записанных дней за 4 недели пока нет, поэтому причину не видно. Твоя норма {n(u.norm)} ккал."
    text = f"За 4 недели подтверждено тобой {many(len(u.full), 'день', 'дня', 'дней')}, в среднем {tens(mean(d['kcal'] for d in u.full))} ккал при норме {n(u.norm)}."
    if u.est:
        return text + f" По твоему дневнику и весу приблизительный расход около {n(u.est['tdee'])} ккал."
    return text + f" Чтобы посчитать твой реальный расход, нужно {REVIEW_DAYS} таких дней и {REVIEW_WEIGHINS} взвешивания: сейчас {len(u.full)} и {len(u.weighins)}."


def party(u):
    return f"Твоя норма сегодня {n(u.now['calories'])} ккал. Съешь до вечера обычные {tens(u.now['calories'] * .55)}, и на застолье останется около {tens(u.now['calories'] * .45)}."


def palms(u):
    return f"Твоя норма белка {u.base['protein']} г в день. В порции мяса или рыбы размером с ладонь около 30 г, значит, таких порций нужно примерно {round(u.base['protein'] * .6 / 30) or 1}. Остальное дадут крупы, молочное и яйца."


def cereal(u):
    carbs = u.base["carbs"] * .3
    return f"На обед тебе подходит около {tens(carbs)} г углеводов. Это примерно {tens(carbs / .65)} г сухой гречки или {tens(carbs / .65 * 2.8)} г готовой."


def lunch(u):
    return f"При норме {n(u.norm)} ккал на обед или ужин тебе подходит тарелка на {tens(u.norm * .3)}–{tens(u.norm * .35)} ккал."


PROTEIN_FOODS = (("творога 5%", 17, {"dairy"}), ("готовой куриной грудки", 30, set()), ("тунца в банке", 23, {"fish"}))


def protein_left(u):
    left = u.now["protein"] - u.eaten["protein"]
    head = f"Сегодня записано {n(u.eaten['protein'])} из {u.now['protein']} г белка"
    if left <= 5:
        return head + ": норма уже есть."
    avoid = {str(a).lower() for a in u.p.allergies or []}
    part = min(left, 40)  # one evening portion
    foods = [f"{tens(part / per * 100)} г {name}" for name, per, contains in PROTEIN_FOODS if not contains & avoid]
    return f"{head}, осталось {n(left)} г. {'Это' if left <= 40 else 'Догонять всё за вечер не нужно, 40 г это'} примерно {' или '.join(foods)}."


def drinks(u):
    text = f"Латте на 300 ккал это {u.pct(300)} твоей нормы ({n(u.norm)} ккал)"
    return text + (f". А весь твой дневной дефицит сейчас около {tens(u.deficit)} ккал." if u.deficit >= 100 else ".")


def per_meal(u):
    meals = u.p.meals_per_day or 4
    text = f"Твоя норма {u.base['protein']} г белка. При {meals}-разовом питании это примерно по {n(u.base['protein'] / meals)} г."
    return text + (f" За последние дни в среднем выходит {n(mean(d['protein'] for d in u.full[-7:]))} г." if len(u.full) >= 3 else "")


def creatine(u):
    age = u.today.year - u.p.birth_year
    if u.p.sex == "female":
        return "Женщин в том исследовании не было, поэтому напрямую на тебя его вывод не переносится."
    return f"Участникам было от 18 до 40 лет, тебе {age}: " + ("результат как раз про твой возраст." if age <= 40 else "на твой возраст вывод переносится с осторожностью.")


def keep_muscle(u):
    text = f"Мышцы защищают белок и силовые. Твоя норма белка {u.base['protein']} г, за 4 недели у тебя {workouts(u.trained)}"
    return text + (f", дефицит около {tens(u.deficit)} ккал ({round(u.deficit / u.burn * 100)}% расхода)." if u.deficit >= 100 else ".")


def cola(u):
    return f"Банка обычной колы 0,33 л это около 140 ккал, {u.pct(140)} твоей нормы. С сахарозаменителем около нуля."


def steps(u):
    return f"При твоих {dec(u.weight)} кг каждая лишняя тысяча шагов это примерно {tens(u.weight * .4)} ккал. 2000 шагов сверху дают около {tens(u.weight * .8)} ккал в день."


def watch(u):
    return f"При твоих {dec(u.weight)} кг час силовой тренировки сверх покоя это примерно {tens(u.weight * 2.5)}–{tens(u.weight * 5)} ккал. Если часы показывают намного больше, не доедай эту разницу."


def growing(u):
    found = lift(u, stuck=False)
    return f"По твоему дневнику польза видна. {found}." if found else \
        f"За 4 недели у тебя {workouts(u.trained)}. Записывай вес и повторы: через пару недель я покажу, что выросло."


def failure(u):
    if u.p.experience in (None, "beginner"):
        return "В анкете у тебя опыт новичка. Пока оставляй 2–3 повтора в запасе: техника сейчас даёт больше, чем отказ." if u.p.experience else None
    return "С твоим опытом хватит 1–2 повторов в запасе, а отказ оставь на последний подход в простых упражнениях."


def one_side(u):
    if not u.p.sessions_per_week:
        return None
    return f"У тебя {workouts(u.p.sessions_per_week)} в неделю. Добавь по одному такому упражнению в две из них, больше не нужно." if u.p.sessions_per_week > 1 else \
        "У тебя одна тренировка в неделю: замени в ней одно упражнение со штангой на вариант с гантелями."


INJURY = {"knees": ("отмечены колени", "жим ногами в неполную глубину, ягодичный мостик, тяги"), "back": ("отмечена спина", "тяги с опорой груди, жим ногами, ягодичный мостик"),
          "shoulders": ("отмечены плечи", "жим гантелей нейтральным хватом, тяги, упражнения на ноги")}


def swap(u):
    if u.p.injury in INJURY:
        part, safe = INJURY[u.p.injury]
        return f"В анкете у тебя {part}. Для замены обычно спокойнее идут {safe}. Ориентируйся на ощущения."
    if u.p.place == "home":
        return "Ты занимаешься дома, поэтому меняй не тренажёр, а сложность: медленнее вниз, пауза внизу, рюкзак с грузом."
    return "Травм в анкете у тебя нет, поэтому подойдёт любая замена с тем же движением."


def stuck(u):
    parts = []
    if found := lift(u, stuck=True):
        parts.append(f"Похоже, застряло вот что. {found}.")
    if u.deficit >= 100:
        parts.append(f"Ты сейчас в дефиците около {tens(u.deficit)} ккал, поэтому удержать вес уже успех.")
    if short := bad_sleep(u):
        parts.append(f"За последнюю неделю сон меньше 7 часов был {many(short, 'раз', 'раза', 'раз')}.")
    return " ".join(parts) or f"За 4 недели у тебя {workouts(u.trained)}. Записывай вес и повторы в каждом подходе, и я найду, что именно застряло."


def short_workout(u):
    bits = []
    if u.p.sessions_per_week and u.p.session_minutes:
        bits.append(f"В анкете у тебя {workouts(u.p.sessions_per_week)} в неделю по {u.p.session_minutes} минут.")
    if u.minutes and 5 <= u.minutes <= 240:
        bits.append(f"Последняя заняла {u.minutes} минут.")
    return " ".join(bits) + " В загруженную неделю лучше сделать каждую короче, чем пропустить." if bits else None


def ill(u):
    save = f", а ещё есть {many(u.freezes, 'заморозка', 'заморозки', 'заморозок')}" if u.freezes else ""
    return f"Серия {many(u.streak, 'день', 'дня', 'дней')} не пострадает: хватит отметить стакан воды{save}. Тренировку спокойно пропускай." if u.streak else \
        "Тренировку спокойно пропускай, план никуда не денется. Воды сегодня: " + dec(water_goal(u.p) / 1000, 2) + " л это твоя норма."


def comeback(u):
    if not u.last:
        return "Записанных тренировок у тебя пока нет. Начни с лёгких весов, чтобы осталось 3–4 повтора в запасе."
    away = (u.today - u.last).days
    if away < 14:
        return f"Твоя последняя тренировка была {day(u.last)}. Форму ты не {u.g('потерял', 'потеряла')}: такой перерыв почти не заметен."
    top = next(iter(u.lifts.items()), None)
    start = ""
    if top:
        kg = max(r[1] for r in top[1])
        start = f" Например, «{top[0]}»: было до {dec(kg)} кг, начни с {dec(max(2.5, round(kg * .65 / 2.5) * 2.5))}."
    return f"Последняя тренировка была {day(u.last)}, прошло {many(away, 'день', 'дня', 'дней')}.{start}"


def travel(u):
    if not (u.p.sessions_per_week and u.p.session_minutes):
        return None
    total = u.p.sessions_per_week * u.p.session_minutes
    return f"Твоя обычная неделя: {workouts(u.p.sessions_per_week)} по {u.p.session_minutes} минут. Треть от неё это {tens(max(20, total / 3))} минут, их можно разбить на две короткие."


def diary(u):
    logged = [d for d in u.days if d["kcal"] > 0]
    if not logged:
        return "За последние 4 недели записей еды нет. Начни с одного приёма сегодня."
    return f"За 4 недели с записями еды {many(len(logged), 'день', 'дня', 'дней')} из {WINDOW}, последняя запись {day(date.fromisoformat(logged[-1]['date']))}."


def pain(u):
    if u.p.injury in INJURY:
        part, safe = INJURY[u.p.injury]
        return f"В анкете у тебя уже {part}. Обычно спокойнее идут {safe}. Если стало хуже, чем было, покажись врачу."
    return "Травм в анкете у тебя не отмечено. Если боль держится, добавь её в анкету: это учитывается при подборе программы."


def bad_sleep(u) -> int:
    return sum(c.sleep in (1, 2) for c in u.checkins)


def sleep(u):
    known = [c for c in u.checkins if c.sleep]
    now = next((c for c in known if c.day == u.today), None)
    if now and now.sleep == 1:
        text = "Сегодня у тебя отмечено меньше 6 часов. Если тренируешься, убери по подходу в каждом упражнении."
    elif known:
        text = f"За последнюю неделю сон отмечен {many(len(known), 'раз', 'раза', 'раз')}, из них меньше 7 часов: {bad_sleep(u)}."
    elif u.p.sleep_hours:
        text = f"В анкете у тебя {dec(u.p.sleep_hours)} ч сна." + (" Это меньше 7 часов, прибавь хотя бы полчаса." if u.p.sleep_hours < 7 else " Это хороший запас.")
    else:
        return "Отвечай на утренний вопрос «Как спалось?», и я покажу, как сон влияет на твои тренировки."
    return text + (" Ты сейчас в дефиците, поэтому сон особенно важен." if u.deficit >= 100 else "")


def shifts(u):
    return f"В анкете у тебя {dec(u.p.sleep_hours)} ч сна. " + ("Считай и дневной сон, цель хотя бы 7 часов за сутки." if u.p.sleep_hours < 7 else "Сохраняй их и после ночных смен, даже если сон разбит на части.") if u.p.sleep_hours else None


def coffee(u):
    poor = sum(c.quality == 1 for c in u.checkins)
    text = f"Разовая доза до 3 мг кофеина на кг считается безопасной для здоровых взрослых. При твоих {dec(u.weight)} кг это около {tens(min(200, u.weight * 3))} мг, примерно две небольшие чашки."
    return text + (f" За неделю плохой сон отмечен {many(poor, 'раз', 'раза', 'раз')}: попробуй сдвинуть последнюю чашку раньше." if poor else "")


def sleepy(u):
    low = sum(c.energy == 1 for c in u.checkins)
    return f"За последнюю неделю мало сил у тебя {many(low, 'раз', 'раза', 'раз')}, сон меньше 7 часов: {bad_sleep(u)}." if u.checkins else sleep(u)


def dizzy(u):
    kcal = "" if u.minor else f" Еды записано {tens(u.eaten['kcal'])} ккал." if u.eaten["kcal"] else " Еда за сегодня пока не записана."
    return f"Воды сегодня записано {dec(u.eaten['water_ml'] / 1000, 2) if u.eaten['water_ml'] else '0'} из {dec(water_goal(u.p) / 1000, 2)} л.{kcal}"


def alcohol(u):
    nxt = u.next_training()
    return f"Пол-литра пива это около 210 ккал, {u.pct(210)} твоей нормы." + (f" Ближайшая тренировка по плану: {nxt}. Накануне лучше не пить." if nxt else "")


def tired(u):
    if 0 < u.deficit < 200:
        return f"Твой дефицит небольшой, около {tens(u.deficit)} ккал в день. Скорее дело в сне и отдыхе."
    if u.deficit >= 200:
        return f"Твой дефицит сейчас около {tens(u.deficit)} ккал в день, это {round(u.deficit / u.burn * 100)}% расхода. С прибавкой на время будет {tens(u.norm + 150)}–{tens(u.norm + 200)} ккал вместо {n(u.norm)}."
    avg = mean(d["kcal"] for d in u.full) if len(u.full) >= 3 else None
    text = f"Цель у тебя «{GOAL_RU[u.goal]}», дефицита в норме нет."
    return text + (f" Но ты ешь в среднем {tens(avg)} ккал при норме {n(u.norm)}: начни с этого." if avg and avg < u.norm * .9 else " Скорее проверь сон и отдых.")


def evening(u):
    total = sum(k for _, k in u.food)
    if total < FULL_DAY * 3:
        return "Запиши полностью хотя бы три дня, и я покажу, какая часть еды приходится на вечер."
    late = round(sum(k for h, k in u.food if h >= 17 or h < 5) / total * 100)
    return f"За последние 7 дней после 17:00 у тебя {late}% калорий." + (" Это много: перенеси часть на завтрак и обед." if late >= 50 else " Днём ты ешь достаточно, поэтому ищи причину в усталости или скуке.")


def over(u):
    return f"Твоя норма за неделю {tens(u.norm * 7)} ккал. Лишние 700 это {dec(700 / (u.norm * 7) * 100)}% от неё, поэтому завтра твои обычные {n(u.norm)}."


def pie(u):
    return f"Кусок пирога это около 350 ккал, {u.pct(350)} твоей дневной нормы и {dec(350 / (u.norm * 7) * 100)}% недельной."


def lazy(u):
    if u.streak >= 3:
        return f"У тебя {many(u.streak, 'день', 'дня', 'дней')} подряд с записями и {workouts(u.trained)} за 4 недели. Это уже не мотивация, а привычка, береги её."
    nxt = u.next_training()
    return f"За 4 недели у тебя {workouts(u.trained)}." + (f" Ближайшая по плану: {nxt}. Договорись с собой только на 10 минут." if nxt else "")


def compare(u):
    if u.trend is None:
        return pace(u)
    share = abs(u.trend) / u.weight * 100
    return f"Твой темп {signed(round(u.trend, 1)) if abs(u.trend) >= .05 else '0'} кг в неделю, это {dec(share)}% веса. Для цели «{GOAL_RU[u.goal]}» ориентир {dec(abs(WEEKLY_RATE[u.goal]), 2)}%."


def enough(u):
    k = sum(d["kcal"] > 0 for d in u.days)
    return f"За 4 недели у тебя записано {many(k, 'день', 'дня', 'дней')}. " + ("Глаз уже натренирован, можно пробовать недели без подсчёта." if k >= 24 else "Пока рано: запиши ещё, чтобы запомнить свои порции.")


ACTIVITY_RU = {"low": "сидячая", "light": "лёгкая", "moderate": "умеренная", "high": "высокая", "very_high": "очень высокая"}


def formula(u):
    p, spend = u.p, maintenance(u.p.sex, u.p.birth_year, u.p.height_cm, u.p.weight_kg, u.p.activity)
    base, plain = spend / ACTIVITY[p.activity], formula_norm(p)
    text = f"Твой расчёт: обмен в покое {n(base)} × активность {dec(ACTIVITY[p.activity], 3)} = {n(spend)} ккал. Для цели «{GOAL_RU[u.goal]}» выходит {n(plain)}."
    return text + (f" Текущая сохранённая норма отличается от формулы, сейчас {n(u.norm)}." if p.kcal_override and p.kcal_override != plain else "")


def changed(u):
    p, plain = u.p, formula_norm(u.p)
    if p.kcal_override:
        return f"Сейчас у тебя {n(u.norm)} ккал, по одной формуле было бы {n(plain)}."
    if u.est:
        return f"У тебя пока норма по формуле, {n(plain)} ккал. Расчёт по дневнику и весу около {n(u.est['tdee'])} ккал. При желании включи предложения пересчёта в приложении; без твоего решения норма не изменится."
    return f"У тебя пока норма по формуле, {n(plain)} ккал. Подтверждено тобой {len(u.full)} из {REVIEW_DAYS} нужных дней, взвешиваний {len(u.weighins)} из {REVIEW_WEIGHINS}."


def training_day(u):
    shift = u.now["carbs_shift"]
    if not shift:
        return f"Сегодня у тебя обычная норма: {n(u.norm)} ккал."
    kind = "день тренировки" if shift > 0 else "день отдыха"
    return f"Сегодня у тебя {kind}: углеводов {'+' if shift > 0 else '−'}{abs(shift)} г, норма {n(u.now['calories'])} ккал вместо {n(u.norm)}."


def activity(u):
    p, spend = u.p, maintenance(u.p.sex, u.p.birth_year, u.p.height_cm, u.p.weight_kg, u.p.activity)
    return f"В анкете у тебя активность «{ACTIVITY_RU[p.activity]}». Она уже добавила к обмену в покое {tens(spend - spend / ACTIVITY[p.activity])} ккал в день."


def streak(u):
    keep = f"Заморозок в запасе: {u.freezes} из {MAX_FREEZES}."
    return (f"Твоя серия сейчас {many(u.streak, 'день', 'дня', 'дней')}. " if u.streak else "Серии сейчас нет, первая запись сегодня её начнёт. ") + keep


def weighing(u):
    if not u.weighins:
        return "За 4 недели взвешиваний пока нет. Первое можно записать прямо в чат: «вес 76,4»."
    text = f"За 4 недели у тебя {many(len(u.weighins), 'взвешивание', 'взвешивания', 'взвешиваний')}, последнее {dec(u.weighins[-1][1])} кг."
    return text + (f" Линия: {signed(round(u.trend, 1))} кг в неделю." if u.trend is not None and abs(u.trend) >= .05 else " Линия почти ровная." if u.trend is not None else "")


def fat_a_day(u):
    if u.deficit >= 100:
        return f"Твой дефицит около {tens(u.deficit)} ккал в день, это примерно {tens(u.deficit / KCAL_PER_KG * 1000)} г в сутки и {dec(u.deficit * 30 / KCAL_PER_KG)} кг за месяц."
    return f"Твоя цель «{GOAL_RU[u.goal]}», дефицита в норме почти нет, поэтому жир сейчас и не должен уходить быстро."


def weeks(kg: float, u) -> str:
    slow = max(2, round(kg / (u.weight * .005)))
    return f"{max(1, round(kg / (u.weight * .01)))}–{many(slow, 'неделя', 'недели', 'недель')}"


def deadline(u):
    target = u.p.target_weight_kg
    kg = u.weight - target if u.lose and target and u.weight - target >= .5 else None
    if kg is None:
        return f"При твоих {dec(u.weight)} кг спокойные 10 кг это {weeks(10, u)}." if u.lose else \
            f"Твоя цель сейчас «{GOAL_RU[u.goal]}». Если решишь худеть, смени её в анкете: норма пересчитается."
    text = f"До твоей цели {dec(target)} кг осталось {dec(kg)} кг. Спокойным темпом это {weeks(kg, u)}."
    return text + (f" Сейчас ты идёшь по {dec(-u.trend)} кг в неделю." if u.trend is not None and u.trend <= -.05 else "")


def satiety(u):
    return f"Чтобы не проголодаться через час, собери в обед около {tens(u.base['protein'] * .3)} г белка и тарелку овощей. Вся порция при твоей норме: {tens(u.norm * .3)}–{tens(u.norm * .35)} ккал."


def fat_norm(u):
    return f"Твоя норма жиров {u.base['fat']} г в день, так что совсем обезжиренное тебе ни к чему." + (
        f" В среднем ты ешь {n(mean(d['fat'] for d in u.full))} г." if len(u.full) >= 3 else "")


def crumbs(u):
    return f"150 ккал в день это {u.pct(150)} твоей нормы, а за месяц набегает 4 500 ккал." + (f" Весь твой дефицит около {tens(u.deficit)} ккал в день, кусочки съедают заметную его часть." if u.deficit >= 100 else "")


def juice(u):
    return f"В дне на соках примерно 5–10 г белка, а твоя норма {u.base['protein']} г."


def ageing(u):
    age = u.today.year - u.p.birth_year
    return f"Тебе {age}. По формуле, которой пользуется Nextly, десять лет убирают из твоей нормы всего около {tens(50 * ACTIVITY[u.p.activity])} ккал в день. Это меньше одного банана."


def ice(u):
    return f"Твоя цель «{GOAL_RU[u.goal]}»: " + ("мышцы тебе важны, поэтому сразу после силовой холод лучше пропускать." if u.gain else "небольшая потеря в росте мышц тебе не так страшна, но и сразу после силовой он не обязателен.")


def stretch(u):
    return f"Твоя тренировка по анкете {u.p.session_minutes} минут. Заложи из них 5 на разминку в движении и 5 на растяжку в конце." if u.p.session_minutes else None


def rested(u):
    if not u.last:
        return None
    away = (u.today - u.last).days
    when = "сегодня" if away == 0 else "вчера" if away == 1 else f"{many(away, 'день', 'дня', 'дней')} назад"
    return f"Твоя последняя записанная тренировка была {when}." + (" Сегодня выбери другие мышцы или прогулку." if away <= 1 else " Отдыха уже достаточно.")


def holiday(u):
    return f"Чтобы не прибавить, на праздниках можно есть до {tens(u.burn)} ккал в день: это примерно твой расход" + (f", а обычная норма {n(u.norm)}." if abs(u.burn - u.norm) >= 100 else ".")


def habit_days(u):
    text = f"Твоя серия записей сейчас {many(u.streak, 'день', 'дня', 'дней')}. " if u.streak else "Серии пока нет, день первый может быть сегодня. "
    return text + ("Привычка уже почти точно закрепилась." if u.streak >= 66 else f"До середины этого срока, 66 дней, осталось {66 - u.streak}.")


def bulky(u):
    return f"У тебя {workouts(u.p.sessions_per_week)} в неделю и цель «{GOAL_RU[u.goal]}». От такой нагрузки «перекачаться» не выйдет." if u.p.sessions_per_week else None


def pms(u):
    return f"Твоя норма {n(u.norm)} ккал. На эти дни спокойно ешь {tens(u.norm + 100)}–{tens(u.norm + 200)}."


def expecting(u):
    text = f"Норма Nextly, {n(u.norm)} ккал, не учитывает ни беременность, ни кормление."
    return text + (" К тому же она рассчитана на похудение. Смени цель в анкете на поддержание и уточни цифры у врача." if u.lose else " Уточни свои цифры у врача.")


def no_cycle(u):
    return f"Твой расход около {tens(u.burn)} ккал" + (f", а норма {n(u.norm)}. До визита к врачу ешь на уровне расхода, а не нормы." if u.deficit >= 100 else ". Не ешь меньше этого до визита к врачу.")


def shy(u):
    if u.trained:
        return f"За 4 недели у тебя уже {workouts(u.trained)}, самое неловкое позади."
    return "Записанных тренировок у тебя пока нет. На первый раз хватит трёх упражнений по два подхода, это 25 минут."


def cook_week(u):
    protein = u.base["protein"] * .3 * 5
    return f"На пять обедов тебе нужно около {tens(protein)} г белка. Это примерно {tens(protein / .3)} г готовой курицы или мяса, по {tens(protein / .3 / 5)} г в контейнер."


def at_home(u):
    if u.p.place == "home":
        return "В анкете у тебя уже отмечено, что ты занимаешься дома, поэтому программа подбирается под это."
    return "Если занимаешься дома, отметь это в анкете: тогда программа обойдётся без тренажёров." if u.p.place is None else \
        "В анкете у тебя место не «дома». Если перешёл на домашние тренировки, поменяй его, и программа подстроится.".replace("перешёл", u.g("перешёл", "перешла"))


def norm_line(u):
    kind = f"это примерно на {tens(u.deficit)} меньше расхода" if u.deficit >= 100 else f"это примерно на {tens(u.norm - u.burn)} больше расхода" if u.gain and u.norm > u.burn else "это примерно твой расход"
    return f"Твоя цель «{GOAL_RU[u.goal]}», норма {n(u.norm)} ккал в день, {kind}. Белка {u.base['protein']} г."


def macros(u):
    b = u.base
    return f"Твоя норма: {n(b['calories'])} ккал, белки {b['protein']} г, жиры {b['fat']} г, углеводы {b['carbs']} г."


def water(u):
    return f"Твоя норма воды {dec(water_goal(u.p) / 1000, 2)} л, сегодня записано {dec(u.eaten['water_ml'] / 1000, 2) if u.eaten['water_ml'] else '0'} л."


def frequency(u):
    return f"В анкете у тебя {workouts(u.p.sessions_per_week)} в неделю, за последние 4 недели сделано {u.trained}." if u.p.sessions_per_week else None


LINES: dict[int, Callable[[Person], str | None]] = {
    201: jump, 202: waist, 203: gym_weight, 204: weekend, 205: pace, 206: intake, 207: party, 208: palms, 209: cereal, 210: lunch,
    211: protein_left, 212: drinks, 213: per_meal, 214: creatine, 215: keep_muscle, 216: cola, 217: steps, 218: watch, 219: growing,
    220: failure, 221: one_side, 222: swap, 223: stuck, 224: short_workout, 225: ill, 226: comeback, 227: travel, 228: diary, 229: pain,
    230: shifts, 231: sleep, 232: coffee, 233: sleepy, 234: dizzy, 235: alcohol, 236: tired, 237: evening, 238: over, 239: pie, 240: lazy,
    241: compare, 242: enough, 243: formula, 244: changed, 245: training_day, 246: activity, 247: streak, 248: weighing,
    249: fat_a_day, 250: waist, 251: deadline, 252: keep_muscle, 253: keep_muscle, 254: satiety, 255: fat_norm, 256: macros, 257: crumbs,
    258: norm_line, 259: pain, 260: water, 261: juice, 262: ageing, 263: ice, 264: stretch, 265: growing, 266: rested,
    268: holiday, 269: travel, 270: sleep, 271: sleep, 272: coffee, 273: water, 274: tired, 275: habit_days, 276: shy, 277: diary,
    278: evening, 279: lunch, 280: diary, 282: growing, 283: diary, 284: norm_line, 285: bulky, 286: frequency, 287: pms, 288: no_cycle,
    289: expecting, 290: expecting, 291: expecting, 292: per_meal, 293: cook_week, 294: protein_left, 295: lunch, 296: at_home, 297: at_home, 510: frequency,
    # the textbook questions, answered only in the chat
    1: norm_line, 2: norm_line, 3: per_meal, 7: pace, 13: norm_line, 14: norm_line, 15: pace, 16: intake, 21: norm_line, 23: keep_muscle,
    26: jump, 28: macros, 35: macros, 36: macros, 42: frequency, 60: sleep, 68: water, 79: weighing, 80: weighing, 93: streak, 99: changed, 100: steps,
}
FOR_MINORS = {219, 220, 221, 222, 224, 225, 226, 227, 229, 230, 231, 233, 234, 240, 247, 259, 260, 264, 266, 270, 271, 273, 275, 276, 286, 296, 297, 510, 42, 60, 68, 93}  # nothing about calories, weight or alcohol

WOMEN = range(285, 292)  # the «Женские вопросы» topic: a man reads the plain answer


def line(item_id: int, u: Person | None) -> str | None:
    if u is None or item_id not in LINES or (u.minor and item_id not in FOR_MINORS) or (item_id in WOMEN and u.p.sex != "female"):
        return None
    try:
        return LINES[item_id](u)
    except Exception:  # a personal line is an extra: the answer itself must always come
        log.exception("faq line %s", item_id)
        return None
