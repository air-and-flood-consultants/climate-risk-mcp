// c075: the type patterns of the other classes match whole words, and some texts reach the class they name. Same device as c068's
// data centre table in test/unit.mjs. Each row: type text, class key after the change.
import { assetClass } from "../../src/impacts.js";
import { eq } from "./check.mjs";

// Type texts that change class (the first table of the c075 spec, 31 rows). "assumed_office" is shown as "Office (assumed: type
// not recognised)".
const changed = [
  ["Plantation", "agricultural"], ["Tea plantation", "agricultural"],
  ["Solar farm", "industrial"], ["Wind farm", "industrial"], ["Windfarm", "industrial"], ["Tank farm", "industrial"],
  ["Mining site", "industrial"], ["Mining company office", "industrial"], ["Bitcoin mining", "industrial"],
  ["Solar park", "industrial"], ["Wind park", "industrial"],
  ["Sports centre", "assumed_office"], ["Transport hub", "assumed_office"], ["Coalmine", "assumed_office"], ["Goldmine", "assumed_office"],
  ["Support office", "office"], ["Portsmouth office", "office"], ["Millennium office", "office"], ["Minehead office", "office"],
  ["Jasmine Court office", "office"],
  ["Southport hospital", "hospital"], ["Dental implant clinic", "healthcare"], ["Factory outlet", "retail"],
  ["Small office", "office"], ["Three-storey office", "office"], ["Multi-storey car park", "assumed_office"],
  ["Smallholding", "agricultural"], ["Retail warehouse", "retail"], ["Presidential office", "office"],
  ["Hyperscale campus", "data_centre"], ["Hyperscale facility", "data_centre"],
];
// Type texts that keep their class: every plain word of every changed pattern, and the words next to them (84 rows).
const kept = [
  ...["Hotel", "Lodge", "Resort", "Hospitality suite"].map((t) => [t, "hotel"]),
  ...["Warehouse", "Data warehouse", "Logistics hub", "Distribution centre", "Depot", "Wholesale", "Storage", "Fulfilment centre",
    "Cold store"].map((t) => [t, "warehouse"]),
  ...["Residential", "Residence", "Home", "Houses", "Housing", "Flat", "Apartment", "Dwelling", "Condo",
    "Millennium House office"].map((t) => [t, "residential"]),
  ...["Industrial", "Factory", "Manufacturing", "Plant", "Power plant", "Refinery", "Mill", "Sawmill", "Flour milling", "Steelworks",
    "Chemical works", "Foundry", "Mine", "Coal mines", "Mineral processing", "Port", "Free port", "Seaport", "Airport", "Heliport",
    "Freeport", "Export processing zone", "Container terminal", "Power station", "Utility", "Substation", "Energy"].map((t) => [t, "industrial"]),
  ...["Agricultural", "Farm", "Dairy farm", "Winery", "Vineyard", "Cropland", "Orchard", "Greenhouse"].map((t) => [t, "agricultural"]),
  ...["Retail", "Shop", "Bookshop", "Shopping centre", "Store", "Department store", "Superstore", "Mall", "Shopping mall", "Megamall",
    "Supermall", "Mini-mall", "Supermarket", "Outlet", "Solar panel shop"].map((t) => [t, "retail"]),
  ["Hospital", "hospital"],
  ...["Clinic", "Health centre", "Medical centre"].map((t) => [t, "healthcare"]),
  ...["Office", "Bank", "Headquarters", "HQ", "Professional services", "Commercial", "Campus"].map((t) => [t, "office"]),
];
eq([changed.length, kept.length], [31, 84], "c075 type table sizes");
const typeTable = [...changed, ...kept];
eq(typeTable.map(([t]) => assetClass(t).key), typeTable.map(([, k]) => k), "type patterns: whole words and order (c075)");
// c074's check, carried from its approval: spaces round a type do not hide its class
eq(assetClass("  Warehouse  ").key, "warehouse", "a type with spaces round it still finds its class (c074)");
