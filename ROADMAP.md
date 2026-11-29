# Roadmap

No roadmap file existed before 28 Nov 2026. This is the working one. The trip ends 6 Dec 2026. Build the day that is live. Leave later ports alone until that morning.

## Done

The public page is up at https://cruise.dlxstudios.ai with a real certificate, Netlify publishing `docs/` from `main`, and the collector refreshing voyage data and the bow cam. The crash-build rule is the general one-off process. This roadmap is the voyage.

The widescreen page has the 45% map, the legend between the map and the bow cam, the voyage block, and the four-tile group (Today, Tonight, Tomorrow, Happening Now). The hotel dot, the quake-zone ring, the title line, and the plain-language labels are in place. Expired weather alerts drop off by themselves.

## Now through Sunday morning Pacific

Saturday night is still the hotel day. Do not flip the page to the ship because UTC has already turned over.

- Keep the collector running. It is the only job that should commit `docs/data` and `docs/cam`. A page change must not include those paths.
- If an NWS alert expires, the page should already hide it. Do not hand-edit the JSON to fake that.
- Do not add Cabo, Mazatlán, or Puerto Vallarta screens while they are still at the hotel.

## Sunday 29 Nov — boarding day

The live day becomes the World Cruise Center when Pacific time reaches Sunday. `nearby.js` already has a one-line boarding note and no port walk. Sail-away is 16:00, still daylight. Sunset that day is 16:44.

Wired for rollover:

- `"You are here"`, initial map focus, and Port Highlights move automatically from Hermosa Beach to World Cruise Center on Sunday morning, then onto the live **Norwegian Encore** AIS marker once she sails.
- `hourBand.js` and `BubbleBoard.jsx` check live AIS distance and speed against Berth 91–93 (`embarkState`) before stating she is alongside or underway.
- The Camera Wall opens on `Vincent Thomas Bridge West Tower` (350 m from the berth) on Day 3 & Day 10, keeping San Pedro feeds (`SR-47`, `I-110`, `Port of LA`) one click apart.

## 30 Nov and the sea days

30 Nov, 4 Dec, and 5 Dec are sea days. Nothing ashore. The sight is the ship and the water. Do not invent a port walk.

## 1 Dec Cabo, 2 Dec Mazatlán, 3 Dec Puerto Vallarta

Notes for these days are already written in `web/src/nearby.js` and stay hidden until that date is the live day. When the morning comes, check that the note still matches the ship’s posted hours. Do not add desert, camel, whale-watch, or all-day trips. Cabo whale watching on this ship is mid-December through mid-April, so it stays off this voyage.

## 6 Dec — off the ship

Morning disembarkation, then the ride home. The day is the ride home, not another port.

## Leave alone unless someone asks

- A cabin-side view. It needs a cabin number that is not in the repo. Do not guess one.
- A photo gallery of other people’s pictures. Trip pics stay on the phone that added them.
- A second Netlify project, a database, accounts, or a paid API key.
- Stateroom tools and later-port galleries that will not be seen before the trip ends.

## After 7 Dec

The collector task is set to stop after 7 Dec 2026. The page can stay up as the record of the voyage. Do not keep scheduling new collection past that date unless someone asks.
