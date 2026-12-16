// JPL Solar System Dynamics, Approximate Positions of the Planets, Table 1
// (1800–2050) and Table 2a/2b (3000 BC–3000 AD), mean ecliptic/equinox J2000.
// Each six-value row is [a, e, i, L, longPeri, longNode] followed by the
// corresponding rates per Julian century. Angular values are degrees.
export const ORBIT_MODELS = {
  modern: {
    validFrom: 2378496.5, // 1800-01-01 UTC
    validTo:  2470172.5,  // 2051-01-01 UTC; conservative exclusive end
    accuracy: 'JPL nominal errors, 1800–2050; see source table',
    coefficients: {
      mercury: [[0.38709927,0.20563593,7.00497902,252.25032350,77.45779628,48.33076593],[0.00000037,0.00001906,-0.00594749,149472.67411175,0.16047689,-0.12534081]],
      venus:   [[0.72333566,0.00677672,3.39467605,181.97909950,131.60246718,76.67984255],[0.00000390,-0.00004107,-0.00078890,58517.81538729,0.00268329,-0.27769418]],
      earth:   [[1.00000261,0.01671123,-0.00001531,100.46457166,102.93768193,0.0],[0.00000562,-0.00004392,-0.01294668,35999.37244981,0.32327364,0.0]],
      mars:    [[1.52371034,0.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],[0.00001847,0.00007882,-0.00813131,19140.30268499,0.44441088,-0.29257343]],
      jupiter: [[5.20288700,0.04838624,1.30439695,34.39644051,14.72847983,100.47390909],[-0.00011607,-0.00013253,-0.00183714,3034.74612775,0.21252668,0.20469106]],
      saturn:  [[9.53667594,0.05386179,2.48599187,49.95424423,92.59887831,113.66242448],[-0.00125060,-0.00050991,0.00193609,1222.49362201,-0.41897216,-0.28867794]],
      uranus:  [[19.18916464,0.04725744,0.77263783,313.23810451,170.95427630,74.01692503],[-0.00196176,-0.00004397,-0.00242939,428.48202785,0.40805281,0.04240589]],
      neptune: [[30.06992276,0.00859048,1.77004347,-55.12002969,44.96476227,131.78422574],[0.00026291,0.00005105,0.00035372,218.45945325,-0.32241464,-0.00508664]],
    },
    correction: {},
  },
  extended: {
    validFrom: 625697.499, // 3000 BC-01-01 proleptic Gregorian; small UTC/TDB boundary allowance
    validTo: 2817152.501, // 3001-01-01; small UTC/TDB boundary allowance
    accuracy: 'JPL nominal errors, 3000 BC–3000 AD; outer-planet error grows',
    coefficients: {
      mercury: [[0.38709843,0.20563661,7.00559432,252.25166724,77.45771895,48.33961819],[0.0,0.00002123,-0.00590158,149472.67486623,0.15940013,-0.12214182]],
      venus:   [[0.72332102,0.00676399,3.39777545,181.97970850,131.76755713,76.67261496],[-0.00000026,-0.00005107,0.00043494,58517.81560260,0.05679648,-0.27274174]],
      earth:   [[1.00000018,0.01673163,-0.00054346,100.46691572,102.93005885,-5.11260389],[-0.00000003,-0.00003661,-0.01337178,35999.37306329,0.31795260,-0.24123856]],
      mars:    [[1.52371243,0.09336511,1.85181869,-4.56813164,-23.91744784,49.71320984],[0.00000097,0.00009149,-0.00724757,19140.29934243,0.45223625,-0.26852431]],
      jupiter: [[5.20248019,0.04853590,1.29861416,34.33479152,14.27495244,100.29282654],[-0.00002864,0.00018026,-0.00322699,3034.90371757,0.18199196,0.13024619]],
      saturn:  [[9.54149883,0.05550825,2.49424102,50.07571329,92.86136063,113.63998702],[-0.00003065,-0.00032044,0.00451969,1222.11494724,0.54179478,-0.25015002]],
      uranus:  [[19.18797948,0.04685740,0.77298127,314.20276625,172.43404441,73.96250215],[-0.00020455,-0.00001550,-0.00180155,428.49512595,0.09266985,0.05739699]],
      neptune: [[30.06952752,0.00895439,1.77005520,304.22289287,46.68158724,131.78635853],[0.00006447,0.00000818,0.00022400,218.46515314,0.01009938,-0.00606302]],
    },
    correction: {
      jupiter: [-0.00012452,0.06064060,-0.35635438,38.35125000],
      saturn: [0.00025899,-0.13434469,0.87320147,38.35125000],
      uranus: [0.00058331,-0.97731848,0.17689245,7.67025000],
      neptune: [-0.00041348,0.68346318,-0.10162547,7.67025000],
    },
  },
};

// Physical properties are compiled from NASA NSSDCA planetary fact sheets.
// Rotational periods and axial tilts are rounded for display; position models
// and render scales never use these rounded physical values.
export const BODIES = [
  { id:'sun', name:'Sol', kind:'star', radiusKm:695700, massKg:1.9884e30, color:[1.0,0.67,0.25], emissive:true, periodHours:609.12, axialTiltDeg:7.25, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html' },
  { id:'mercury', name:'Mercurio', kind:'planet', radiusKm:2439.7, massKg:3.30e23, color:[0.65,0.61,0.56], periodHours:1407.6, axialTiltDeg:0.034, periodDays:87.969, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/mercuryfact.html' },
  { id:'venus', name:'Venus', kind:'planet', radiusKm:6051.8, massKg:4.87e24, color:[0.88,0.67,0.37], periodHours:-5832.5, axialTiltDeg:177.36, periodDays:224.701, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html' },
  { id:'earth', name:'Tierra', kind:'planet', radiusKm:6371.0, equatorialRadiusKm:6378.137, polarRadiusKm:6356.752, massKg:5.9722e24, color:[0.18,0.47,0.78], periodHours:23.9345, axialTiltDeg:23.43928, periodDays:365.256, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html', orbitLabel:'baricentro Tierra–Luna (proxy)' },
  { id:'mars', name:'Marte', kind:'planet', radiusKm:3389.5, massKg:6.42e23, color:[0.77,0.31,0.19], periodHours:24.6229, axialTiltDeg:25.19, periodDays:686.980, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html' },
  { id:'jupiter', name:'Júpiter', kind:'planet', radiusKm:69911, massKg:1.898e27, color:[0.78,0.63,0.48], periodHours:9.925, axialTiltDeg:3.13, periodDays:4332.59, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/jupiterfact.html' },
  { id:'saturn', name:'Saturno', kind:'planet', radiusKm:58232, massKg:5.68e26, color:[0.83,0.73,0.51], periodHours:10.656, axialTiltDeg:26.73, periodDays:10759.22, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/saturnfact.html' },
  { id:'uranus', name:'Urano', kind:'planet', radiusKm:25362, massKg:8.68e25, color:[0.40,0.76,0.80], periodHours:-17.24, axialTiltDeg:97.77, periodDays:30688.5, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/uranusfact.html' },
  { id:'neptune', name:'Neptuno', kind:'planet', radiusKm:24622, massKg:1.02e26, color:[0.29,0.43,0.87], periodHours:16.11, axialTiltDeg:28.32, periodDays:60182, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/neptunefact.html' },
  { id:'moon', name:'Luna', kind:'satellite', primaryId:'earth', radiusKm:1737.4, massKg:7.342e22, color:[0.68,0.69,0.67], periodHours:655.728, axialTiltDeg:6.68, periodDays:27.321661, source:'https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html', orbitLabel:'vector lunar geocéntrico; Tierra representada por el proxy Tierra–Luna' },
];

export const JPL_SOURCE = 'https://ssd.jpl.nasa.gov/planets/approx_pos.html';
export const AU_KM = 149597870.7;
export const EARTH_OBLIQUITY_DEG = 23.43928;
