---
name: blender-3d
description: Headless Blender и 3D→спрайты на телефоне/в Debian: установка Blender, процедурная лепка, voxel remesh, риг, анимации, рендер Cycles CPU в спрайт-атласы, экспорт GLB, импорт CC0/KayKit моделей, а также Sculpta для процедурных существ.
---

# Blender 3D → спрайты (headless, телефон / Debian ARM64)

Навык для задач «сделать 3D-модель / анимацию / спрайт-атлас / GLB» без GUI: Blender запускается из консоли (`blender -b -P script.py`), рендерит Cycles CPU и отдаёт PNG/спрайт-атласы/GLB. В конце — что мы уже пробовали (Sculpta, CC0, KayKit) и реальные замеры.

## 1. Установка и проверка

В Debian-контейнере (на AndroPI — через `box`, если shell не внутри контейнера):

```bash
apt-get update && apt-get install -y blender
blender --version
```

Проверено: **Blender 4.3.2** из Debian-репозитория (~77 МБ), headless работает на ARM64/телефоне. Для рендера спрайтов хватает CPU Cycles; GPU не нужен.

Запуск скрипта:

```bash
blender -b -P script.py
# или с аргументами после --
blender -b -P script.py -- model.glb 128 16
```

Внутри `bpy` аргументы: `sys.argv[sys.argv.index("--") + 1:]`.

## 2. Быстрый шаблон: импорт GLB → рендер PNG

```python
import bpy, math, mathutils, os

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath="/path/model.glb")
sc = bpy.context.scene

# убрать лишнее из сцены
for o in list(sc.objects):
    if o.type in ("LIGHT", "CAMERA") or o.name.startswith("Icosphere"):
        bpy.data.objects.remove(o, do_unlink=True)

# свет
bpy.ops.object.light_add(type='SUN', location=(2, -3, 4))
sun = bpy.context.object
sun.data.energy = 3.2
sun.data.angle = math.radians(15)
sun.rotation_euler = (math.radians(52), 0, math.radians(20))
bpy.ops.object.light_add(type='AREA', location=(-2, 2, 2.5))
fill = bpy.context.object
fill.data.energy = 180
fill.data.size = 4

# ортокамера
cam_d = bpy.data.cameras.new('cam')
cam = bpy.data.objects.new('cam', cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
cam_d.type = 'ORTHO'
cam_d.ortho_scale = 2.95

# камера смотрит на (0, 0, CZ); az=0 — вид спереди (модель смотрит в -Y)
CZ = 1.30
def place(az_deg):
    a = math.radians(az_deg)
    D = 5.0
    cam.location = (D * math.sin(a), -D * math.cos(a), CZ)
    dv = mathutils.Vector((0, 0, CZ)) - mathutils.Vector(cam.location)
    cam.rotation_euler = dv.to_track_quat('-Z', 'Y').to_euler()

place(0)

# рендер
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 16
sc.cycles.use_denoising = False
sc.render.resolution_x = 128
sc.render.resolution_y = 128
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.world = bpy.data.worlds.new('W')
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.80, 0.84, 0.92, 1)
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.55
sc.render.filepath = "/tmp/out.png"
bpy.ops.render.render(write_still=True)
```

Важно:
- `sc.view_settings.view_transform = 'Standard'` — иначе AgX/Filmic вымывает цвета пиксель-арта.
- `film_transparent = True` + `color_mode = 'RGBA'` для спрайтов с прозрачным фоном.
- `use_denoising = False` на CPU быстрее и без артефактов «мыла» на маленьких спрайтах.

## 3. Процедурная лепка из примитивов (эллипсоиды → глина)

Приём: собрать тело из эллипсоидов/капсул, слить в один меш, прогнать **Voxel Remesh** (эффект глины), затем Smooth.

```python
import bpy

def ell(name, loc, size, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=24, ring_count=16, radius=1.0, location=loc, rotation=rot
    )
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o

parts = [
    ell("barrel", (0.0, 0, 0.56), (0.46, 0.145, 0.155)),
    ell("chest",  (0.27, 0, 0.60), (0.17, 0.14, 0.16)),
    # ... остальные части тела
]

bpy.ops.object.select_all(action='DESELECT')
for p in parts:
    p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.object

m = body.modifiers.new("Remesh", 'REMESH')
m.mode = 'VOXEL'
m.voxel_size = 0.016       # 0.008 — детально/тяжело, 0.024 — грубо/быстро
m.use_smooth_shade = True
bpy.ops.object.modifier_apply(modifier=m.name)

sm = body.modifiers.new("Smooth", 'SMOOTH')
sm.factor = 0.75
sm.iterations = 4
bpy.ops.object.modifier_apply(modifier=sm.name)
```

Материалы (Blender 4.x, Principled BSDF):

```python
def mkmat(name, rgb, rough=0.85, emit=0.0):
    mt = bpy.data.materials.new(name)
    mt.use_nodes = True
    b = mt.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1)
        b.inputs["Emission Strength"].default_value = emit
    return mt
```

Полезные числа из нашего волка:
- `voxel_size` 0.016 + Smooth ×4 → ~30k вершин, хороший силуэт; 0.024 + Smooth ×7 — быстрее, глаже, меньше деталей.
- Отдельные мелкие детали (глаза, клыки, когти, пряди шерсти) лучше **не** пускать в общий remesh, а делать отдельными объектами/материалами.
- Оси Blender: **Z вверх, +X вперёд, +Y влево**. Для KayKit-совместимости (модель смотрит в **-Y**, az=0 — спереди) корень армтуры поворачивают на `-90°` по Z.

## 4. Риг и процедурные анимации

Простой путь: скелет из цепочек костей + жёсткие веса (каждая деталь → своя кость) или плавные веса по расстоянию до сегмента кости.

```python
# армтура
bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
arm = bpy.context.object
arm.name = "Rig"
eb = arm.data.edit_bones
# ... добавить кости через eb.new(name), head/tail/parent ...
bpy.ops.object.mode_set(mode='OBJECT')

# привязать меш
mod = wolf.modifiers.new("Armature", 'ARMATURE')
mod.object = arm
wolf.parent = arm
```

Веса по расстоянию (для мягкого тела): для каждой вершины взять 3 ближайших сегмента костей, вес `1 / (d + 0.018)^4`, отсечь вклад `< 0.07`, нормализовать. Для отдельных деталей (глаза/уши/когти) проще жёсткий вес на одну кость.

Анимации можно не хранить в actions, а считать позы функциями `t ∈ [0,1)`:

```python
import math

def deg(a): return math.radians(a)
def ss(k): return k * k * (3 - 2 * k)          # smoothstep
def bump(t, a, b, c, d):                       # 0→1 [a..b], 1 [b..c], 1→0 [c..d]
    ...

def pose_walk(t):
    w = 2 * math.pi * t
    # диагональные пары ног: FL/HR = w, FR/HL = w + pi
    ...

def apply_pose(pose):
    for name, rot in pose.items():
        pb = arm.pose.bones[name]
        pb.rotation_mode = 'XYZ'
        pb.rotation_euler = tuple(deg(v) for v in rot)
```

Для GLB-анимаций из готовых паков (KayKit) используй `bpy.data.actions`:

```python
acts = {a.name[:-4] if a.name.endswith("_Rig") else a.name: a for a in bpy.data.actions}
arm.animation_data_create()

def set_action(name):
    a = acts[name]
    arm.animation_data.action = a
    # Blender 4.4+: слоты действий
    if hasattr(arm.animation_data, "action_slot") and arm.animation_data.action_slot is None and getattr(a, "slots", None):
        arm.animation_data.action_slot = a.slots[0]
    return a.frame_range
```

Кадры для атласа (8 кадров по длительности):

```python
f0, f1 = set_action("Walking_A")
frames = [f0 + (f1 - 1 - f0) * i / (FRAMES - 1) for i in range(FRAMES)]
for i, fr in enumerate(frames):
    sc.frame_set(int(fr), subframe=fr - int(fr))
    bpy.context.view_layer.update()
    sc.render.filepath = f"/tmp/frames/walk_{i}.png"
    bpy.ops.render.render(write_still=True)
```

Привязка оружия к руке (KayKit `handslot.r`):

```python
from mathutils import Euler
HAND_ROT = Euler((0, math.radians(90), 0)).to_matrix().to_4x4()
pb = arm.pose.bones["handslot.r"]
blade.matrix_world = arm.matrix_world @ pb.matrix @ HAND_ROT
```

## 5. Спрайт-атласы и кадрирование (главные грабли)

Мы рендерим **5 ракурсов** `az = [0, 45, 90, 135, 180]` (0 — спереди), а 3 зеркальных (`225/270/315`) получаем отражением по X в игре. 4 анимации × 8 кадров × 5 ракурсов = **160 кадров** на модель.

Атлас: ширина `8 × res`, высота `5 × res` (строки — ракурсы, столбцы — кадры). В JSON: `frames`, `fps`, `src_frames`, `dirs`.

**Якорь ног (чтобы спрайт не «парил»):** если в игре ноги ставятся на `anchor = 0.9375` высоты кадра (сверху), то центр ортокамеры по Z:

```python
ortho_scale = 1.95
anchor = 0.9375          # 15/16 сверху
CZ = ortho_scale * (anchor - 0.5)   # 0.853125 при 1.95
# камера смотрит горизонтально на высоту CZ
```

Проверка: bbox низа лап в idle должен давать ~`0.94` от верха кадра. Если `ortho_scale`/`CZ` не согласованы с якорем игры — спрайт визуально висит или тонет в земле.

Ещё:
- Рендер 192×192 и даунскейл до 128 — суперсэмплинг, спрайты чище.
- `sc.render.resolution_x/y = 128`, `samples = 16`, Cycles CPU: **160 кадров ≈ 20–45 с** на телефоне (зависит от модели).
- Импорт GLB + 3/4-рендер 360×360 Cycles ≈ 5–6 с на модель.
- Превью кадров удобно склеивать в контактный лист (`PIL`) и смотреть глазами до сборки атласа.

## 6. Экспорт GLB

```python
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath="/path/out.glb",
    export_format='GLB',
    use_selection=True,
    export_apply=True,
)
```

Проверено на процедурном волке: экспорт GLB ~2.9 с, ~10k вершин / 1.6 МБ.

## 7. Что мы уже пробовали для 3D (итоги и замеры)

### Sculpta (`klmz/sculpta`, Rust, headless SDF)
- Сборка на aarch64: `cargo build --release -p sculpta-cli` ≈ 52 с; бинарь `target/release/sculpta`.
- Использование: `sculpta spec`, `sculpta eval model.sculpta --coarse 2 --render out.png`, `--poses`, `--out model.glb`.
- Результаты: `horse.sculpta` — 2.99 с, 73 666 вершин, 147 328 граней, watertight, 28 костей, GLB 6.9 МБ; свой волк (`chain` + `loft` + `blend` + `fold(y)` + `crease`, 25 костей, позы walk/snarl) — 2.99 с, 77 154 вершины, watertight.
- Плюсы: быстро, сразу даёт watertight-меш и скелет, удобно для процедурных существ/3D-превью.
- Минусы: вид «манекена» — нет UV/текстур/шерсти/мелкой формы, только плоские материалы; качество сильно зависит от ручного подбора `loft`/`blend`.
- Грабли: имена костей у `chain` из 3 сегментов — `tail_1..tail_3`, а не `tail_4`; `attach("tail_4")` падает.
- Вывод: Sculpta — вспомогательный инструмент для быстрых ригованных существ, **не** основной визуал игры.

### CC0 low-poly модели
- Репозиторий: `https://github.com/mintdotgg/free-low-poly-models` — 272 GLB, ~33 МБ, CC0 (Quaternius + Kenney).
- Примеры: `low-poly-gray-wolf.glb` (1962 трис, 112 КБ, 1.9 м), `low-poly-knight-character.glb` (780 трис), `low-poly-fantasy-dragon.glb` (1344 трис), `low-poly-skeleton-warrior.glb` (1810 трис).
- Плюс: сразу узнаваемый стилизованный вид с запечёнными цветами.
- Минус: **анимаций и ригера нет** (`actions=0`) — только статичные спрайты/8-направленные пре-рендеры или ручной риг в Blender.
- Скрипт рендера: импорт GLB → bbox → свет SUN+AREA → ортокамера 3/4 → Cycles CPU 24 сэмпла 360×360; контактный лист для сравнения.

### KayKit (CC0, готовые анимации)
- Паки `KayKit-Character-Pack-Skeletons-1.0` и `Adventures` (CC0) — есть готовый риг и actions.
- Скелет-воин: `Characters/gltf/Skeleton_Warrior.glb`; анимации `Idle`, `Walking_A`, `1H_Melee_Attack_Chop`, `Death_A`; меч `Assets/gltf/Skeleton_Blade.gltf` крепится к `handslot.r`.
- Рендер 160 кадров 128×128 (4 анимации × 8 кадров × 5 ракурсов) — 44.3 с; атласы 318–470 КБ каждый.
- Кадрирование по анимациям: idle/walk `ortho 3.15 @ (0,0,1.32)`, attack `3.35 @ (0,0,1.40)`, death `3.70 @ (0,0.95,0.75)` — иначе замах/смерть обрезаются.

### Итоговое решение
Для качества внешнего вида игрока/мобов — **пре-рендер 3D-моделей в спрайт-атласы** (Blender headless + CC0/KayKit/свои модели), а не 3D-движок в рантайме. Sculpta оставить для быстрых процедурных существ с ригом. Пилот проверялся на локальном Canvas 2D тест-сайте: 8 направлений (5 строк + зеркало), 4 анимации, сравнение старых 32px и новых 128px спрайтов.

## 8. Чек-лист

1. Проверить `blender --version`; если нет — `apt-get install -y blender`.
2. Для готовой модели: `import_scene.gltf` → убрать лишние объекты → свет → ортокамера → `view_transform='Standard'`.
3. Для своей модели: эллипсоиды → join → Voxel Remesh → Smooth → материалы → (опционально) армтура/веса → позы.
4. Сначала отрендерить 1 кадр/контактный лист и посмотреть глазами: силуэт, кадрирование, якорь ног, цвета.
5. Собрать атлас: 8 кадров × 5 ракурсов, прозрачный PNG; проверить bbox низа лап.
6. Для GLB: `export_scene.gltf(..., export_format='GLB', export_apply=True)`.
7. Тяжёлые сцены/много кадров — писать лог в файл и запускать через сервис/фон, чтобы не терять прогресс.
