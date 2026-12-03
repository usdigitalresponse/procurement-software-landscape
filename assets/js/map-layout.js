// Where each government's circle goes on the landscape page's map. The page
// (index.html) draws the map from this list, and scripts/check-data.js checks that every
// government except a benchmark has a position here.
//
// The map is one equal circle per government on a hex grid, so every circle is the same
// distance from its neighbors. Each entry is keyed by the record's Abbreviation and gives
// [x, row]: odd rows are shifted half a step, so their x values end in .5. The states
// follow PresentationGO's circle tile grid map of the USA; the territories are added
// near Hawaii and Florida.
//
// In the browser this file defines window.mapLayout. In Node.js, require() it.

(function (mapLayout) {
  mapLayout.MAP_HEX = {
    AK: [0, 0], ME: [11, 0],
    VT: [9.5, 1], NH: [10.5, 1],
    WA: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2],
    WI: [5, 2], MI: [7, 2], NY: [9, 2], MA: [10, 2],
    RI: [11, 2],
    ID: [1.5, 3], WY: [2.5, 3], SD: [3.5, 3], IA: [4.5, 3],
    IL: [5.5, 3], IN: [6.5, 3], OH: [7.5, 3], PA: [8.5, 3],
    NJ: [9.5, 3], CT: [10.5, 3],
    OR: [1, 4], NV: [2, 4], CO: [3, 4], NE: [4, 4], MO: [5, 4],
    KY: [6, 4], WV: [7, 4], MD: [8, 4], DE: [9, 4],
    CA: [1.5, 5], AZ: [2.5, 5], UT: [3.5, 5], KS: [4.5, 5],
    AR: [5.5, 5], TN: [6.5, 5], VA: [7.5, 5], NC: [8.5, 5],
    DC: [11.5, 5],
    NM: [3, 6], OK: [4, 6], LA: [5, 6], MS: [6, 6],
    AL: [7, 6], SC: [8, 6],
    MP: [-.5, 7], TX: [3.5, 7], GA: [7.5, 7],
    GU: [-1, 8], HI: [0, 8], FL: [8, 8],
    AS: [-.5, 9], PR: [9.5, 9], VI: [10.5, 9],
  };
})(typeof module !== "undefined" && module.exports ? module.exports : (window.mapLayout = {}));
