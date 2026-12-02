"""Strength level of the four main barbell lifts against StrengthLog's standards (training logs of 17 296 men and
7 112 women, https://www.strengthlog.com/strength-standards/): the 1RM, in kg, that beats 5 / 25 / 50 / 75 / 95 %
of lifters of the same sex and bodyweight."""

# lift -> library exercises it covers (free-exercise-db ids), its name
LIFTS = {
    "bench": ({"Barbell_Bench_Press_-_Medium_Grip", "Wide-Grip_Barbell_Bench_Press"}, "Жим лёжа"),
    "squat": ({"Barbell_Squat", "Barbell_Full_Squat"}, "Присед"),
    "deadlift": ({"Barbell_Deadlift", "Sumo_Deadlift"}, "Становая тяга"),
    "ohp": ({"Standing_Military_Press", "Barbell_Shoulder_Press"}, "Жим стоя"),
}
LEVELS = ["Старт", "Начинающий", "Любитель", "Средний", "Продвинутый", "Элита"]
PERCENTILES = [0, 5, 25, 50, 75, 95]

# bodyweight -> 1RM for beginner, novice, intermediate, advanced, elite; every 5 kg of bodyweight
_M = {"from": 50, "bench": "24 38 47 55 86|30 45 55 66 98|36 52 64 76 108|41 58 71 85 118|46 64 78 94 127|50 69 84 102 135|54 74 90 109 143|58 79 96 116 151|62 83 101 123 158|66 87 106 129 164|69 91 111 135 170|72 95 116 140 176|75 99 120 146 182|78 102 124 151 187|81 105 128 156 193|83 109 132 160 198|86 112 136 165 202|88 114 139 169 207|91 117 143 173 211",
      "squat": "36 57 70 80 97|40 64 79 91 114|44 70 87 102 129|48 75 94 112 143|51 80 100 120 157|54 84 106 129 169|57 89 112 137 180|60 93 118 144 191|63 97 123 151 201|65 100 127 157 210|67 104 132 164 219|70 107 136 169 228|72 110 140 175 236|74 113 144 180 244|76 116 148 186 252|77 118 152 191 259|79 121 155 195 266|81 124 159 200 272|82 126 162 204 279",
      "deadlift": "47 72 96 113 132|52 80 106 125 149|57 87 114 136 164|62 94 122 146 179|66 100 129 155 192|69 106 136 164 204|73 111 142 172 216|76 116 148 179 226|79 121 154 187 236|82 125 159 193 246|85 130 164 200 255|88 134 169 206 264|91 137 174 212 272|93 141 178 217 280|95 145 182 223 288|98 148 186 228 295|100 151 190 233 302|102 154 194 238 309|104 157 197 242 315",
      "ohp": "21 29 34 37 43|24 33 38 42 50|25 35 42 47 57|27 38 45 51 63|29 41 48 55 69|30 43 51 59 74|32 45 53 62 79|33 47 56 66 83|35 49 58 69 88|36 51 61 72 92|37 53 63 74 96|38 54 65 77 99|39 56 67 79 103|40 57 68 82 106|41 59 70 84 110|42 60 72 86 113|43 61 73 88 116|44 63 75 90 118|44 64 76 92 121"}
_F = {"from": 40, "bench": "17 27 35 39 53|19 29 37 43 59|20 30 39 46 65|21 32 40 49 65|22 33 42 51 75|23 34 43 54 79|24 35 45 56 83|25 36 46 58 87|26 37 47 60 91|27 38 48 62 94|27 39 49 63 97|28 40 50 65 100|29 41 51 67 103|29 42 52 68 106|30 42 53 69 108|30 43 54 71 111|31 44 54 72 113",
      "squat": "20 40 58 73 91|21 43 61 77 98|22 44 63 80 105|23 46 65 83 111|24 48 67 85 117|25 49 68 87 122|26 51 70 90 127|27 52 71 92 131|28 53 73 93 135|29 54 74 95 139|29 55 75 97 143|30 56 76 98 147|31 57 77 100 150|31 58 78 101 153|32 59 79 103 156|33 60 80 104 159|33 60 81 105 162",
      "deadlift": "34 51 66 84 107|35 55 70 90 115|36 58 74 95 122|37 61 78 99 128|38 64 81 103 135|39 67 84 107 140|39 69 86 111 145|40 71 89 114 150|41 73 91 117 154|41 75 94 120 159|42 77 96 122 163|42 79 98 125 166|43 80 99 127 170|43 82 101 130 173|44 83 103 132 176|44 85 105 134 179|45 86 106 136 182",
      "ohp": "12 20 24 28 33|12 21 25 29 36|13 22 27 31 39|14 22 27 32 41|14 23 28 34 43|15 24 29 35 45|15 24 30 36 47|15 25 31 37 49|16 25 31 38 50|16 25 32 39 52|16 26 32 40 53|17 26 33 41 55|17 27 33 41 56|17 27 34 42 57|18 27 34 43 58|18 28 35 43 59|18 28 35 44 60"}


def thresholds(lift: str, sex: str, bodyweight: float) -> list[float]:
    """The five levels' 1RM at this bodyweight: linear between the table's rows, its ends beyond them."""
    table = _M if sex == "male" else _F
    rows = [[float(x) for x in r.split()] for r in table[lift].split("|")]
    pos = min(max((bodyweight - table["from"]) / 5, 0), len(rows) - 1)
    i, frac = int(pos), pos - int(pos)
    nxt = rows[min(i + 1, len(rows) - 1)]
    return [a + (b - a) * frac for a, b in zip(rows[i], nxt, strict=True)]


def level(lift: str, sex: str, bodyweight: float, one_rm: float) -> dict:
    """Level 0..5 (0 — below «Начинающий»), roughly how many lifters of the same sex and weight are weaker, and the next
    level's 1RM."""
    t = [0.0, *thresholds(lift, sex, bodyweight)]
    k = max(i for i in range(6) if one_rm >= t[i])
    if k == 5:
        pct = min(99, 95 + round((one_rm / t[5] - 1) * 20))
    else:
        pct = round(PERCENTILES[k] + (PERCENTILES[k + 1] - PERCENTILES[k]) * (one_rm - t[k]) / (t[k + 1] - t[k]))
    nxt = {"label": LEVELS[k + 1], "kg": round(t[k + 1])} if k < 5 else None
    return {"level": k, "label": LEVELS[k], "percentile": pct, "next": nxt}
