# NEX v3 — модель для поз и анимации

Тело, руки и ножки — отдельные формы на скелете, на каждом кадре они заново сплавляются (модификаторы Remesh + Smooth). Поэтому руку можно поднять, вытянуть вперёд или повернуть Некса боком: плечо не рвётся и не раздувается, как в v2. Силуэт и экран взяты из замеров v2.

- `nex.py` — модель, скелет, глаза (`happy`, `open`, `sleep`, `strain`, `star`), свет, камера. Поза — одна строка: `N.pose(yaw=10, armR=(140, 10, 1.3))`.
- `app.py` — то же для приложения: все настроения в трёх цветах (`python3 app.py render /tmp/nex`, потом `python3 app.py pack /tmp/nex`). Спящий Некс — не ролик, а слои `nap-*.webp`: их двигает сам экран (`SleepingNex` в `Mascot.tsx`), поэтому медленное дыхание не распадается на кадры.
- `posters.py` — сцены для постеров бота (`python3 posters.py /tmp/posters`, около 15 минут; JPEG кладутся в `backend/bot/assets/posters`).
- `scenes.py` — предметы (гантели, кубок, стакан), позы `pose_*` и стикеры `anim_*`. Новая поза или стикер — новая функция.
- Готовые стикеры лежат в `backend/bot/assets/stickers` (512×512, VP9 с прозрачностью, до 256 КБ): `hello`→`happy`, `party`→`celebrate`, `gym`→`encouraging`, `calm`→`calm`, `sad`→`sad`, `sleep`→`rest`, `winner`→`workout-done`, `eat`→`eating`, `think`→`thinking`. Бот сам меняет их в наборе при запуске. Позы 1024×1024 — в `out/*.png`.
- Локальные демонстрационные стикеры и позы находятся также в `out/`; система гардероба описана в `WARDROBE.md`.

```sh
pip install bpy==5.3.1        # или сам Blender; нужен ffmpeg с libvpx-vp9
python3 scenes.py out pose_trophy
python3 scenes.py out anim_hello --frames 0,20,40 --size 360   # черновик из трёх кадров
python3 scenes.py out anim_hello                               # готовый .webm и .blend с ключами анимации
```

`.blend` появляется рядом с роликом: его можно открыть в Blender и править анимацию руками. В репозиторий он не кладётся, его создаёт команда.
