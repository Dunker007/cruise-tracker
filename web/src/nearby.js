// Places that fit the day they are actually in. Later ports stay quiet until that date.

const NCL = {
  cabo: 'https://www.ncl.com/shore-excursions/search?port=CSL',
  mazatlan: 'https://www.ncl.com/shore-excursions/search?port=MZT',
  vallarta: 'https://www.ncl.com/shore-excursions/search?port=PVR',
  landsEnd: 'https://www.ncl.com/shore-excursions/CSL_02/Land-s-End-Boat-Tour',
  mazamazing: 'https://www.ncl.com/shore-excursions/MZT_51/Mazamazing-Cruise-Experience',
};

const BY_DATE = {
  '2026-11-28': {
    kicker: 'Tonight, a walk',
    note: 'From the hotel at 125 PCH. All of these are on foot. The sun sets at 4:45 PM.',
    items: [
      {
        tag: 'Walk',
        title: 'The beach, the Strand, and the pier',
        detail:
          'About 15 minutes west. Hermosa Beach Pier is at 1 Pier Ave. Hennessey’s Tavern, 8 Pier Ave, is on the Strand and open until 2 AM.',
        href: 'https://www.hennesseystavern.com/hermosa-beach',
        link: 'Hennessey’s',
      },
      {
        tag: 'Tonight',
        title: 'The Lighthouse Cafe',
        detail:
          '30 Pier Ave, the same walk. Posted for tonight: Joe’s Band at 4 PM, Snapback at 8 PM. 21+.',
        href: 'https://www.thelighthousecafe.net/',
        link: 'Lineup',
      },
      {
        tag: 'Tonight',
        title: 'Comedy & Magic Club',
        detail:
          '1018 Hermosa Ave, about 15 minutes. 10 comics at 8 PM, doors 6:30, $27, 18+. Tickets only from the club.',
        href: 'https://thecomedyandmagicclub.com/',
        link: 'Tickets',
      },
      {
        tag: 'Walk',
        title: 'Baran’s 2239',
        detail: '502 PCH, about 5 minutes up the highway. Opens at 5 PM if they want dinner without the pier.',
      },
    ],
  },
  '2026-11-29': {
    kicker: 'Boarding day',
    note: 'The ship is the plan. She sails from the World Cruise Center at 4:00 PM. No time for a port walk.',
    items: [],
  },
  '2026-11-30': {
    kicker: 'At sea',
    note: 'Nothing ashore today.',
    items: [],
  },
  '2026-12-01': {
    kicker: 'Ashore in Cabo',
    note: 'Tender port, 11:00 AM to 7:00 PM. These fit an early tender and a boat back before the last one. The longer desert and sailing trips do not.',
    items: [
      {
        tag: 'On your own',
        title: 'The marina and Médano Beach',
        detail:
          'The tender lands at the marina. Médano Beach is the walk from there. The arch is a boat, not a walk. Come back before the last tender.',
      },
      {
        tag: 'NCL',
        title: 'Land’s End boat',
        detail: 'About 1 hour. The arch and the beaches at the point. NCL lists it from $60.',
        href: NCL.landsEnd,
        link: 'NCL',
      },
      {
        tag: 'NCL',
        title: 'The Famous Arch and semi-sub',
        detail: 'About 2 hours. The arch, then a glass-bottom look. Listed with the other Cabo add-ons.',
        href: NCL.cabo,
        link: 'Cabo add-ons',
      },
    ],
  },
  '2026-12-02': {
    kicker: 'Ashore in Mazatlán',
    note: 'Alongside 8:00 AM to 6:00 PM. The cruise pier is not in the old town.',
    items: [
      {
        tag: 'On your own',
        title: 'Malecón and the cathedral square',
        detail:
          'A pulmonía from the pier, not a walk. The malecón, the cathedral, and Plazuela Machado. Back well before 6.',
      },
      {
        tag: 'NCL',
        title: 'Old Town trolley',
        detail: 'About 3.5 hours. Cathedral, the fisherman monument, and the cliff divers when they are going. From $69.',
        href: NCL.mazatlan,
        link: 'Mazatlán add-ons',
      },
      {
        tag: 'NCL',
        title: 'Mazamazing',
        detail: 'About 5 hours, so it takes the morning. A trimaran to Deer Island, with lunch. NCL lists it from $160.',
        href: NCL.mazamazing,
        link: 'NCL',
      },
    ],
  },
  '2026-12-03': {
    kicker: 'Ashore in Puerto Vallarta',
    note: 'Alongside 8:00 AM to 6:00 PM. One outing, not a chain of them. Sayulita and the all-day boat villages do not fit a 6:00 PM sail.',
    items: [
      {
        tag: 'On your own',
        title: 'The malecón, the parish, and Río Cuale',
        detail:
          'A short taxi from the cruise terminal, then on foot. The boardwalk, Our Lady of Guadalupe, and the island market. Easy to be back early.',
      },
      {
        tag: 'NCL',
        title: 'Discover Puerto Vallarta',
        detail: 'About 4 hours. The malecón, the church, and Cuale Island with a guide. NCL lists it from $50.',
        href: NCL.vallarta,
        link: 'Vallarta add-ons',
      },
      {
        tag: 'NCL',
        title: 'Las Caletas',
        detail: 'About 6 hours, so it is the day. Catamaran to the cove, beach, and lunch. NCL lists it from $200.',
        href: NCL.vallarta,
        link: 'Vallarta add-ons',
      },
    ],
  },
  '2026-12-04': {
    kicker: 'At sea',
    note: 'Nothing ashore today.',
    items: [],
  },
  '2026-12-05': {
    kicker: 'At sea',
    note: 'Last night aboard. Nothing ashore.',
    items: [],
  },
  '2026-12-06': {
    kicker: 'Off the ship',
    note: 'Alongside at 7:00 AM. The day is the ride home.',
    items: [],
  },
};

export function nearbyFor(date) {
  return BY_DATE[date] || null;
}
