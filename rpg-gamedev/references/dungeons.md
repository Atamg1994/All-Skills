# Подземелья

## Какой алгоритм брать
| Нужно | Алгоритм |
|---|---|
| Комнаты и коридоры | случайные комнаты + минимальное остовное дерево + петли (сделано в dungeon.mjs) |
| Ровное деление на комнаты | BSP |
| Пещеры | клеточный автомат: ~45% стен, 4-5 проходов «стена, если соседей-стен >= 5», потом убрать отрезанные области |
| Извилистые ходы | drunkard's walk |
| Из ручных кусочков по правилам стыковки | Wave Function Collapse |
| Интересный маршрут с обходными путями | cyclic generation (Unexplored) |
| Уровни из шаблонов по сетке | как в Spelunky |

## Генератор из этого скила
```js
import { generate, ascii } from './scripts/dungeon.mjs';
const map = generate({ seed: 'floor-3', w: 64, h: 48, rooms: 12, loops: 0.15, patrol: 2 });
// map.grid: 0 стена, 1 пол, 2 запертая дверь
// map.rooms[i]: type (start|fight|treasure|key|boss), depth, mobs[{x,y,level,patrol}]
```
Клиенту и серверу достаточно одного seed. Замок ставится не на каждой карте
(если нет подходящего коридора, `map.lock === null`).
Когда игрок берёт ключ, сервер меняет клетку `lock` на пол.

## Проверки любой карты
1. Все комнаты достижимы (заливка BFS).
2. Ключ доступен без двери, босс за дверью недоступен.
3. Мобы стоят на полу, рядом со стартом их нет.
4. Тот же seed даёт ту же карту.

## Читать дальше
- https://www.redblobgames.com/pathfinding/a-star/introduction.html — поиск пути
- https://journal.stuffwithstuff.com/2014/12/21/rooms-and-mazes — комнаты и лабиринты
- https://gamedev.net/forums/topic/642621-my-procedural-dungeon-generation-algorithm-explained-for-my-game-tinykeep/ — алгоритм TinyKeep
- https://www.boristhebrave.com/?p=798 — генерация в Unexplored
- https://www.pcgbook.com/chapter03.pdf — глава учебника про подземелья
