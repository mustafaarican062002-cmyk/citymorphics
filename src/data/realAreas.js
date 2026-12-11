// A real-world, editable study window around central Kızılay, Ankara.
// It is a practical analysis boundary, not an official neighborhood boundary.
export const kizilayStudyArea = {
  type: 'Feature',
  properties: {
    name: 'Kızılay · Ankara',
    boundaryType: 'editable study window',
    source: 'CityMorphics demo extent',
  },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [32.849, 39.918],
        [32.858, 39.918],
        [32.858, 39.924],
        [32.849, 39.924],
        [32.849, 39.918],
      ],
    ],
  },
};
