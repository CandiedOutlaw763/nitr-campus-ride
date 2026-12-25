# NIT Rourkela in 3D

A 3D model of the NIT Rourkela campus that runs in a browser. Walk around, borrow a cycle, or ride.
It is an unofficial fan project and is not made or endorsed by the institute.

**Play it: https://nitr-campus-ride.vercel.app**

![A rider on a four-wheeled scooter beside the flag garden](share.jpg)

## Play on your own computer

Double-click `start.bat` (needs Python). For a phone on the same Wi-Fi, use `start-for-phone.bat` and open the address it shows, held sideways.

| Key | Action |
|---|---|
| W A S D or arrows | Move |
| Mouse | Look around (click to lock the pointer) |
| Shift / Space | Faster / brake |
| F / E / H | Get on or off / talk / horn |
| V / M / T | Change view / map / time of day |

The name you enter matters: two people have their own rides. Their names also work if typed during play, followed by Enter.

## How it is made

- **Layout:** roads, buildings, ponds and trees are placed from open map and satellite data by `tools/build_world.py`.
- **Buildings:** real outlines. Floors, windows and colours were matched by eye to photographs, so they are close, not exact.
- **Landmarks:** the main building, main gate, Golden Jubilee Building, auditorium, library canopy, pool and stand are modelled by hand in `js/buildings.js`.
- **Vehicles:** original designs in `js/vehicles.js`.
- **Speed:** distant trees are flat pictures, people are animated on the graphics chip, and the game lowers its resolution slightly if frames run late.

## Credits

| What | Source | Licence |
|---|---|---|
| Roads, names, many buildings | © OpenStreetMap contributors | ODbL |
| More building outlines | Overture Maps (Google Open Buildings, Microsoft) | ODbL / CC BY 4.0 |
| Tree heights | Meta and World Resources Institute, canopy height map | CC BY 4.0 |
| Ground height | Copernicus DEM GLO-30, © DLR and Airbus, provided by the EU and ESA | Free with credit |
| Ground colour, ponds | Contains modified Copernicus Sentinel data 2026 | Free with credit |
| People and animations | Microsoft Rocketbox | MIT |
| Ground and leaf textures | Poly Haven, ambientCG | CC0 |
| 3D engine | three.js | MIT |

Licence texts are in `THIRD-PARTY-NOTICES.md`.

Google Maps, Street View and web photographs were only looked at for reference. None of their images are included.
