"""The client's questionnaire as a PDF (fpdf2, same look and fonts as the report): sports history, health, analyses, lifestyle.
data: {"name", "person": [(label, value)], "form": the Intake dict from backend/api/intake.py}"""
from datetime import date

from backend.api import intake as spec
from backend.bot.report import ACCENT, INK, MUTED, Report, d, printable


class Form(Report):
    def __init__(self, data: dict):
        data = {**data, "since": date.today(), "until": date.today()}
        super().__init__(data)
        self.set_title("Анкета клиента Nextly")

    def header(self):
        if self.page_no() == 1:
            return
        self.set_font("Manrope", "I", 8)
        self.set_text_color(*MUTED)
        self.cell(0, 5, f"Nextly · анкета клиента · {self.who()}", new_x="LMARGIN", new_y="NEXT")
        self.ln(2)

    def text_block(self, label: str, value: str | None):
        """A label over a paragraph; «—» when the client left it empty (that is also information for a coach)."""
        self.set_font("Manrope", "", 8)
        self.set_text_color(*MUTED)
        self.cell(0, 4.5, label, new_x="LMARGIN", new_y="NEXT")
        self.set_font("Manrope", "I", 9.5)
        self.set_text_color(*INK)
        self.multi_cell(0, 5, printable(value or "") or "—", new_x="LMARGIN", new_y="NEXT")
        self.ln(1.5)


def render(data: dict) -> bytes:
    f, pdf = data["form"], Form(data)
    pdf.add_page()
    pdf.set_font("Manrope", "B", 10)
    pdf.set_text_color(*ACCENT)
    pdf.cell(0, 5, "Nextly", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(1)
    pdf.h1("Анкета клиента")
    pdf.set_font("Manrope", "I", 10.5)
    pdf.set_text_color(*INK)
    pdf.cell(0, 6, pdf.who(), new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("Manrope", "", 8.5)
    pdf.set_text_color(*MUTED)
    pdf.cell(0, 5, f"Заполнена в приложении · сформирована {d(date.today())}", new_x="LMARGIN", new_y="NEXT")
    if data.get("person"):
        pdf.h2("Основное", need=30)
        pdf.facts(data["person"])

    pdf.h2("Спортивный опыт", need=50)
    if f["sports"]:
        pdf.grid(["Чем занимался(ась)", "Когда", "Уровень, заметки"], [[s["sport"], s["period"] or "—", s["note"] or "—"] for s in f["sports"]], [60, 35, 77])
    else:
        pdf.text_block("Виды спорта", None)
    pdf.facts([("Регулярные занятия", spec.BREAK.get(f["break_since"], "")), ("Сейчас в неделю", "" if f["per_week"] is None else f"{f['per_week']} трен."),
               ("Где занимается", spec.PLACE.get(f["place"], "")), ("Инвентарь", printable(f["equipment"]))])
    pdf.text_block("Цели и пожелания", f["goals"])

    pdf.h2("Здоровье", need=60)
    pdf.text_block("Хронические состояния", ", ".join(spec.CONDITIONS[c] for c in f["conditions"]) or "не отмечены")
    pdf.text_block("Травмы и операции", f["injuries"])
    pdf.text_block("Принимаемые лекарства", f["meds"])
    pdf.text_block("Противопоказания и ограничения", f["contraindications"])
    pdf.text_block("Разрешение врача на тренировки", spec.DOCTOR.get(f["doctor_ok"], ""))

    pdf.h2("Анализы", need=40)
    if f["analyses"]:
        pdf.grid(["Показатель", "Значение", "Дата"], [[a["name"], a["value"] or "—", a["date"] or "—"] for a in f["analyses"]], [80, 60, 32])
    else:
        pdf.text_block("Результаты", None)
    if f["analyses_note"]:
        pdf.text_block("Комментарий", f["analyses_note"])

    pdf.h2("Образ жизни", need=50)
    pdf.facts([("Работа", spec.WORK.get(f["work"], "")), ("Сон", "" if f["sleep_hours"] is None else f"{f['sleep_hours']:g} ч".replace(".", ",")),
               ("Курение", spec.SMOKING.get(f["smoking"], "")), ("Алкоголь", spec.ALCOHOL.get(f["alcohol"], ""))])
    pdf.text_block("Питание: ограничения и привычки", f["diet"])
    return bytes(pdf.output())
