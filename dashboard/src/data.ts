// Real rows: newest 40 active USDOT registrations, FMCSA Company Census File, pulled 9 Dec 2026.
export interface Site { domain: string; index: string; reason: string; http: number; title: string; words: number; sitemap: number; found_by: string }
export interface Avail { d: string; k: string }
export interface Dupe { n: string; c: string; s: string; r: number }
export interface Carrier {
  dot: string; name: string; dba: string; city: string; state: string;
  phone: string; email: string; emailKind: string; pu: string; drv: string; add: string;
  site: Site | null; avail: Avail[]; taken: string[]; dupes: Dupe[]; dupeCount: number;
}
export const ROWS: Carrier[] = [
 {
  "dot": "9991804",
  "name": "A&M DIRECT DELIVERY LLC",
  "dba": "",
  "city": "RIDGEWAY",
  "state": "SC",
  "phone": "8033380836",
  "email": "amdirectdeliveryllc@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "aandmdirectdelivery.com",
    "k": "legal:full"
   },
   {
    "d": "amdirectdelivery.com",
    "k": "legal:full"
   },
   {
    "d": "aandmdirect.com",
    "k": "legal:core"
   },
   {
    "d": "aandmdirectllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "a-and-m-direct-delivery.com",
    "k": "legal:hyphen"
   },
   {
    "d": "am-direct-delivery.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "aand.com",
   "mdd.com",
   "amdirect.com",
   "amdirectllc.com"
  ],
  "dupes": [
   {
    "n": "DIRECT DELIVERY",
    "c": "ST PETERSBURG",
    "s": "FL",
    "r": 0.909
   },
   {
    "n": "DIRECT DELIVERY INC",
    "c": "MATTHEWS",
    "s": "NC",
    "r": 0.909
   },
   {
    "n": "DIRECT DELIVERY INC",
    "c": "BELPRE",
    "s": "OH",
    "r": 0.909
   }
  ],
  "dupeCount": 5
 },
 {
  "dot": "9989920",
  "name": "HEIDE CONTRACTING INC",
  "dba": "",
  "city": "MARIETTA",
  "state": "GA",
  "phone": "4704695627",
  "email": "alex@heidecontracting.com",
  "emailKind": "own",
  "pu": "16",
  "drv": "8",
  "add": "20261203",
  "site": {
   "domain": "heidecontracting.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "Professional Contractors in Atlanta | Heide Contracting",
   "words": 829,
   "sitemap": 122,
   "found_by": "existing:email"
  },
  "avail": [
   {
    "d": "heidecontractingllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "heide-contracting.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [],
  "dupes": [
   {
    "n": "HEIDEN CONSTRUCTION INC",
    "c": "KEARNEY",
    "s": "NE",
    "r": 0.833
   },
   {
    "n": "HEIDER CONSTRUCTION INC",
    "c": "TEWKSBURY",
    "s": "MA",
    "r": 0.833
   }
  ],
  "dupeCount": 2
 },
 {
  "dot": "9988935",
  "name": "LUDWIG'S HOTSHOT",
  "dba": "",
  "city": "INDEPENDENCE",
  "state": "IA",
  "phone": "3195091193",
  "email": "ludwigs.hotshot@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "4",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "ludwigshotshot.com",
    "k": "legal:full"
   },
   {
    "d": "ludwigshotshotllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "ludwig-s-hotshot.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "ludwigs.com",
   "lsh.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9988026",
  "name": "TEAM KARIM FLEET & LOGISTICS LLC",
  "dba": "",
  "city": "ABILENE",
  "state": "TX",
  "phone": "8329935049",
  "email": "teamkarimllc@aol.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261202",
  "site": null,
  "avail": [
   {
    "d": "teamkarimfleetandlogistics.com",
    "k": "legal:full"
   },
   {
    "d": "teamkarimfleetlogistics.com",
    "k": "legal:full"
   },
   {
    "d": "teamkarimfleetand.com",
    "k": "legal:core"
   },
   {
    "d": "teamkarimfleet.com",
    "k": "legal:core"
   },
   {
    "d": "teamkarimfleetandllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "teamkarimfleetllc.com",
    "k": "legal:core+llc"
   }
  ],
  "taken": [
   "teamkarim.com",
   "tkfl.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9981742",
  "name": "AROUND THE WORLD TRANSPORTS LLC",
  "dba": "",
  "city": "PHILADELPHIA",
  "state": "PA",
  "phone": "4452864761",
  "email": "aroundtheworldtransports1@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "4",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "aroundworldtransports.com",
    "k": "legal:full"
   },
   {
    "d": "aroundworldllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "around-world-transports.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "aroundworld.com",
   "awt.com"
  ],
  "dupes": [
   {
    "n": "AROUND THE WORLD TRANSPORT INC",
    "c": "DALLAS",
    "s": "GA",
    "r": 0.978
   }
  ],
  "dupeCount": 1
 },
 {
  "dot": "9977065",
  "name": "ELITE TRANSPORT AND LOGISTICS LLC",
  "dba": "",
  "city": "INDIANAPOLIS",
  "state": "IN",
  "phone": "4632820089",
  "email": "etlogistics1@outlook.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "1",
  "add": "20261202",
  "site": null,
  "avail": [
   {
    "d": "elitetransportandlogistics.com",
    "k": "legal:full"
   },
   {
    "d": "eliteandllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "elite-transport-and-logistics.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "eliteand.com",
   "elitetransport.com",
   "etl.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9976013",
  "name": "HAJ TRUCKING LLC",
  "dba": "",
  "city": "STRONGSVILLE",
  "state": "OH",
  "phone": "2167039023",
  "email": "accounting@hajtruckingllc.com",
  "emailKind": "own",
  "pu": "1",
  "drv": "1",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "hajtrucking.com",
    "k": "legal:full"
   },
   {
    "d": "haj-trucking.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "hajtruckingllc.com",
   "haj.com",
   "hajllc.com",
   "hajtruckingllc.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9974201",
  "name": "OPERATIONAL WASTE TRANSPORT, LLC.",
  "dba": "",
  "city": "YULEE",
  "state": "FL",
  "phone": "5618461453",
  "email": "andrew@operationalwaste.com",
  "emailKind": "own",
  "pu": "1",
  "drv": "2",
  "add": "20261207",
  "site": {
   "domain": "operationalwaste.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "OWT | Operational Waste Transport — Jacksonville, FL",
   "words": 858,
   "sitemap": 4,
   "found_by": "existing:email"
  },
  "avail": [
   {
    "d": "operationalwastetransport.com",
    "k": "legal:full"
   },
   {
    "d": "operationalwastellc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "operational-waste-transport.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "owt.com"
  ],
  "dupes": [
   {
    "n": "OPERATION TRANSPORT LLC",
    "c": "LANCASTER",
    "s": "CA",
    "r": 0.826
   }
  ],
  "dupeCount": 1
 },
 {
  "dot": "9970734",
  "name": "NEVER 2 L8 LOGISTICS LLC",
  "dba": "",
  "city": "GRAND PRAIRIE",
  "state": "TX",
  "phone": "7262339382",
  "email": "urrietajavi24@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261205",
  "site": null,
  "avail": [
   {
    "d": "never2l8logistics.com",
    "k": "legal:full"
   },
   {
    "d": "never2l8llc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "never-2-l8-logistics.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "never2l8.com",
   "never2.com",
   "n2ll.com"
  ],
  "dupes": [
   {
    "n": "NEVER 2 FAR LOGISTICS LLC",
    "c": "WINTER HAVEN",
    "s": "FL",
    "r": 0.878
   },
   {
    "n": "NEVER 2 FARR LOGISTICS LLC",
    "c": "LANGHORNE",
    "s": "PA",
    "r": 0.857
   },
   {
    "n": "NEVER FOLD LOGISTICS",
    "c": "CARTERET",
    "s": "NJ",
    "r": 0.85
   }
  ],
  "dupeCount": 8
 },
 {
  "dot": "9968366",
  "name": "BIG BELLY AND SON TRUCKING LLC",
  "dba": "",
  "city": "CERULEAN",
  "state": "KY",
  "phone": "2708812865",
  "email": "stevenhoward138@gmail.com",
  "emailKind": "free",
  "pu": "5",
  "drv": "4",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "bigbellyandson.com",
    "k": "legal:core"
   },
   {
    "d": "bigbellyandsonllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "big-belly-and-son-trucking.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "bigbellyandsontrucking.com",
   "bigbelly.com",
   "bbst.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9965524",
  "name": "DAVIS CAROLINA HAULING, LLC",
  "dba": "",
  "city": "ROANOKE RAPIDS",
  "state": "NC",
  "phone": "2525784268",
  "email": "daviscarolinahaulingllc@gmail.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "2",
  "add": "20261205",
  "site": null,
  "avail": [
   {
    "d": "daviscarolina.com",
    "k": "legal:core"
   },
   {
    "d": "daviscarolinallc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "davis-carolina-hauling.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "daviscarolinahauling.com",
   "dch.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9962153",
  "name": "JWL RANCH LLC",
  "dba": "",
  "city": "OGDEN",
  "state": "UT",
  "phone": "8014521078",
  "email": "absoluteunderground3@gmail.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "1",
  "add": "20261207",
  "site": null,
  "avail": [
   {
    "d": "jwlranch.com",
    "k": "legal:full"
   },
   {
    "d": "jwlranchllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "jwl-ranch.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9961959",
  "name": "MORALES TRUCK LLC",
  "dba": "",
  "city": "GONZALES",
  "state": "LA",
  "phone": "2255126761",
  "email": "cesarm15913@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "moralestruck.com",
    "k": "legal:full"
   },
   {
    "d": "moralestruckllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "morales-truck.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [],
  "dupes": [
   {
    "n": "MORALES C TRUCKING LLC",
    "c": "JACKSON",
    "s": "WY",
    "r": 0.897
   },
   {
    "n": "MORALES TRUCKING",
    "c": "SAN ANTONIO",
    "s": "TX",
    "r": 0.897
   },
   {
    "n": "MORALES TRUCKING",
    "c": "SANJOSE",
    "s": "CA",
    "r": 0.897
   }
  ],
  "dupeCount": 21
 },
 {
  "dot": "9956276",
  "name": "SEECHARAN ENTERPRISES INC",
  "dba": "FUNBUS, FITNESS FUN ON WHEELS",
  "city": "SPRING",
  "state": "TX",
  "phone": "6313755475",
  "email": "northhouston@funbuses.com",
  "emailKind": "own",
  "pu": "3",
  "drv": "2",
  "add": "20261202",
  "site": null,
  "avail": [
   {
    "d": "seecharanenterprises.com",
    "k": "legal:full"
   },
   {
    "d": "seecharanllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "seecharan-enterprises.com",
    "k": "legal:hyphen"
   },
   {
    "d": "funbusfitnessfunonwheels.com",
    "k": "dba:full"
   },
   {
    "d": "funbus-fitness-fun-on-wheels.com",
    "k": "dba:hyphen"
   },
   {
    "d": "funbusfitnessfunonwheelsllc.com",
    "k": "dba:core+llc"
   }
  ],
  "taken": [
   "funbuses.com",
   "seecharan.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9954682",
  "name": "ON TIME FREIGHT BROKERS INC.",
  "dba": "",
  "city": "INDIANAPOLIS",
  "state": "IN",
  "phone": "4169885048",
  "email": "ksidhu0308@gmaill.com",
  "emailKind": "free",
  "pu": "0",
  "drv": "",
  "add": "20261202",
  "site": {
   "domain": "ontimebrokers.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "On Time Brokers | Southern California Construction Hauling & Dump Site Services - Contact Us",
   "words": 409,
   "sitemap": 9,
   "found_by": "legal:core"
  },
  "avail": [
   {
    "d": "ontimefreightbrokers.com",
    "k": "legal:full"
   },
   {
    "d": "ontimebrokersllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "on-time-freight-brokers.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "ontime.com",
   "otfb.com"
  ],
  "dupes": [
   {
    "n": "TIMELINE FREIGHT BROKERS LLC",
    "c": "LAKE STATION",
    "s": "IN",
    "r": 0.851
   }
  ],
  "dupeCount": 1
 },
 {
  "dot": "9948311",
  "name": "E CREWS TRUCKING LLC",
  "dba": "",
  "city": "LIVERPOOL",
  "state": "NY",
  "phone": "3159351830",
  "email": "ericcrews1227@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261203",
  "site": {
   "domain": "ecrews.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "ecrews.com - Premium Domain For Sale - Premium Domain",
   "words": 3625,
   "sitemap": 1,
   "found_by": "legal:core"
  },
  "avail": [
   {
    "d": "ecrewstrucking.com",
    "k": "legal:full"
   },
   {
    "d": "ecrewsllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "e-crews-trucking.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "ect.com"
  ],
  "dupes": [
   {
    "n": "CREWS TRUCKING",
    "c": "BROXTON",
    "s": "GA",
    "r": 0.933
   },
   {
    "n": "CREWS TRUCKING INC",
    "c": "LURAY",
    "s": "SC",
    "r": 0.933
   },
   {
    "n": "CREWS TRUCKING, LLC",
    "c": "HEFLIN",
    "s": "AL",
    "r": 0.933
   }
  ],
  "dupeCount": 4
 },
 {
  "dot": "9947927",
  "name": "PRO-DRAIN LLC",
  "dba": "",
  "city": "WYOMING",
  "state": "MI",
  "phone": "0000000000",
  "email": "professional.drain@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261207",
  "site": null,
  "avail": [
   {
    "d": "prodrainllc.com",
    "k": "legal:core+llc"
   }
  ],
  "taken": [
   "prodrain.com",
   "pro-drain.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9946891",
  "name": "YMQ TRANSPORT LLC",
  "dba": "",
  "city": "DEARBORN",
  "state": "MI",
  "phone": "3134136989",
  "email": "ymqtransportllc@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261205",
  "site": null,
  "avail": [
   {
    "d": "ymqtransport.com",
    "k": "legal:full"
   },
   {
    "d": "ymqllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "ymq-transport.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "ymq.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9944778",
  "name": "DOUBLE JS AUTO TRANSPORTATION LLC",
  "dba": "",
  "city": "FONTANA",
  "state": "CA",
  "phone": "9092227183",
  "email": "joseph_r57@yahoo.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261204",
  "site": null,
  "avail": [
   {
    "d": "doublejsautotransportation.com",
    "k": "legal:full"
   },
   {
    "d": "doublejsauto.com",
    "k": "legal:core"
   },
   {
    "d": "doublejsautollc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "double-js-auto-transportation.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "doublejs.com",
   "djat.com"
  ],
  "dupes": [
   {
    "n": "DOUBLE A & A TRANSPORTATION LLC",
    "c": "DAYTON",
    "s": "OH",
    "r": 0.889
   },
   {
    "n": "DOUBLE A TRANSPORTATION INC",
    "c": "APPLE VALLEY",
    "s": "CA",
    "r": 0.885
   },
   {
    "n": "DOUBLE A TRANSPORTATION LLC",
    "c": "SHREVEPORT",
    "s": "LA",
    "r": 0.885
   }
  ],
  "dupeCount": 22
 },
 {
  "dot": "9943610",
  "name": "PLT LLC",
  "dba": "",
  "city": "PARKER",
  "state": "CO",
  "phone": "7206620910",
  "email": "shane.pebley13@yahoo.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261202",
  "site": null,
  "avail": [],
  "taken": [
   "plt.com",
   "pltllc.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9941078",
  "name": "MEALS FROM THE HEARTLAND, INC",
  "dba": "",
  "city": "WEST DES MOINES",
  "state": "IA",
  "phone": "0000000000",
  "email": "accounting@mealsfromtheheartland.org",
  "emailKind": "own",
  "pu": "2",
  "drv": "5",
  "add": "20261202",
  "site": {
   "domain": "mealsfromtheheartland.org",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "Meals from the Heartland | Feed Children. Inspire Hope.",
   "words": 923,
   "sitemap": 44,
   "found_by": "existing:email"
  },
  "avail": [
   {
    "d": "mealsfromheartland.com",
    "k": "legal:full"
   },
   {
    "d": "mealsfromheartlandllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "meals-from-heartland.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "mealsfrom.com",
   "mfh.com",
   "mealsfromtheheartland.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9935043",
  "name": "JAGS TRANSPORT SERVICES LLC",
  "dba": "",
  "city": "EL PASO",
  "state": "TX",
  "phone": "4322481650",
  "email": "jagstransport78@outlook.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "4",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "jagstransportservices.com",
    "k": "legal:full"
   },
   {
    "d": "jags-transport-services.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "jags.com",
   "jagsllc.com",
   "jagstransport.com",
   "jts.com"
  ],
  "dupes": [
   {
    "n": "JAGS TRANSPORTATION SERVICES LLC",
    "c": "MORIARTY",
    "s": "NM",
    "r": 0.902
   }
  ],
  "dupeCount": 1
 },
 {
  "dot": "9933904",
  "name": "CRUZ RV SALESLLC",
  "dba": "",
  "city": "ELGIN",
  "state": "TX",
  "phone": "5127606880",
  "email": "cruzrvsales@gmail.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "2",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "cruzrvsalesllc.com",
    "k": "legal:full"
   },
   {
    "d": "cruzrvsalesllcllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "cruz-rv-salesllc.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "cruzrv.com",
   "crs.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9932582",
  "name": "PFG TRANSPORT LLC",
  "dba": "",
  "city": "TULSA",
  "state": "OK",
  "phone": "4059629394",
  "email": "yuba@pfgstores.com",
  "emailKind": "own",
  "pu": "9",
  "drv": "4",
  "add": "20261207",
  "site": null,
  "avail": [
   {
    "d": "pfgtransport.com",
    "k": "legal:full"
   },
   {
    "d": "pfg-transport.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "pfgstores.com",
   "pfg.com",
   "pfgllc.com",
   "pfgstores.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9931803",
  "name": "THE MONTGOMERY GROUP MANAGEMENT COMPANY",
  "dba": "",
  "city": "PHILADELPHIA",
  "state": "PA",
  "phone": "2679703330",
  "email": "themontgomerymanagementgroup@gmail.com",
  "emailKind": "free",
  "pu": "3",
  "drv": "4",
  "add": "20261202",
  "site": {
   "domain": "montgomerygroup.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "Montgomery Group - Welcome",
   "words": 406,
   "sitemap": 8,
   "found_by": "legal:first2"
  },
  "avail": [
   {
    "d": "montgomerygroupmanagement.com",
    "k": "legal:full"
   },
   {
    "d": "montgomerymanagementllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "montgomery-group-management.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "montgomerymanagement.com",
   "mgm.com"
  ],
  "dupes": [
   {
    "n": "MONTGOMERY MANAGEMENT LLC",
    "c": "PHOENIX",
    "s": "AZ",
    "r": 0.875
   }
  ],
  "dupeCount": 1
 },
 {
  "dot": "9931433",
  "name": "CROSS THE LINE TRUCKING LLC",
  "dba": "",
  "city": "LONGVIEW",
  "state": "TX",
  "phone": "4305886855",
  "email": "crossthelinetrucking@yahoo.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "4",
  "add": "20261205",
  "site": {
   "domain": "crosslinetrucking.com",
   "index": "blocked",
   "reason": "meta robots noindex",
   "http": 200,
   "title": "Coming Soon",
   "words": 13,
   "sitemap": 0,
   "found_by": "legal:full"
  },
  "avail": [
   {
    "d": "crosslinellc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "cross-line-trucking.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "crossline.com",
   "clt.com"
  ],
  "dupes": [
   {
    "n": "CROSS EYE TRUCKING LLC",
    "c": "VICTORIA",
    "s": "TX",
    "r": 0.865
   },
   {
    "n": "CROSS 8 TRUCKING LLC",
    "c": "EWING",
    "s": "VA",
    "r": 0.857
   },
   {
    "n": "CROSS H TRUCKING LLC",
    "c": "WAGONER",
    "s": "OK",
    "r": 0.857
   }
  ],
  "dupeCount": 6
 },
 {
  "dot": "9923971",
  "name": "D LOGISTICS LLC",
  "dba": "",
  "city": "BRUNSWICK",
  "state": "OH",
  "phone": "4404477874",
  "email": "volodymyr.dryhush@icloud.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261203",
  "site": null,
  "avail": [],
  "taken": [
   "dlogistics.com",
   "d-logistics.com"
  ],
  "dupes": [
   {
    "n": "LOGISTICS & COMPANY LLC",
    "c": "MILWAUKEE",
    "s": "WI",
    "r": 0.9
   },
   {
    "n": "LOGISTIC C & L LLC",
    "c": "RANDOLPH",
    "s": "NJ",
    "r": 0.842
   }
  ],
  "dupeCount": 2
 },
 {
  "dot": "9923147",
  "name": "READYYETI MOVING LLC",
  "dba": "",
  "city": "CASTLE ROCK",
  "state": "CO",
  "phone": "8479900893",
  "email": "mark@readyyetimoving.com",
  "emailKind": "own",
  "pu": "1",
  "drv": "1",
  "add": "20261204",
  "site": null,
  "avail": [
   {
    "d": "readyyetimovingllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "readyyeti-moving.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "readyyetimoving.com",
   "readyyetimoving.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9921405",
  "name": "CLC CORDERO TRANSPORT LLC",
  "dba": "",
  "city": "KINGSBURY",
  "state": "TX",
  "phone": "8304020585",
  "email": "clc.cordero.transportation@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261203",
  "site": null,
  "avail": [
   {
    "d": "clccorderotransport.com",
    "k": "legal:full"
   },
   {
    "d": "clccordero.com",
    "k": "legal:core"
   },
   {
    "d": "clccorderollc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "clc-cordero-transport.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "cct.com"
  ],
  "dupes": [
   {
    "n": "CORDERO TRANSPORT",
    "c": "GUAYANILLA",
    "s": "PR",
    "r": 0.895
   },
   {
    "n": "CORDERO TRANSPORT INC",
    "c": "MELROSE PARK",
    "s": "IL",
    "r": 0.895
   },
   {
    "n": "CORDERO TRANSPORT LLC",
    "c": "GREENWOOD",
    "s": "IN",
    "r": 0.895
   }
  ],
  "dupeCount": 5
 },
 {
  "dot": "9917724",
  "name": "ANCHORS UP LLC",
  "dba": "NORTHSTAR HAULING",
  "city": "COCOA",
  "state": "FL",
  "phone": "8105698577",
  "email": "northstarhauling.ops@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "8",
  "add": "20261207",
  "site": null,
  "avail": [
   {
    "d": "northstar-hauling.com",
    "k": "dba:hyphen"
   }
  ],
  "taken": [
   "anchorsup.com",
   "anchors-up.com",
   "anchorsupllc.com",
   "northstarhauling.com"
  ],
  "dupes": [
   {
    "n": "ANCHORS UP INC",
    "c": "LONG BEACH",
    "s": "CA",
    "r": 1.0
   }
  ],
  "dupeCount": 1
 },
 {
  "dot": "9916295",
  "name": "TWO FRIENDS AUTO BODY",
  "dba": "",
  "city": "WINTHROP",
  "state": "MA",
  "phone": "6172073327",
  "email": "2friendsautobody@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261206",
  "site": null,
  "avail": [
   {
    "d": "twofriendsautobodyllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "two-friends-auto-body.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "twofriendsautobody.com",
   "twofriends.com",
   "tfab.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9915300",
  "name": "GLOBAL ROUTE SUPPLY CHAIN LLC",
  "dba": "",
  "city": "SAINT PAUL",
  "state": "MN",
  "phone": "6518428759",
  "email": "info@globalroutesupplychain.com",
  "emailKind": "own",
  "pu": "0",
  "drv": "",
  "add": "20261205",
  "site": {
   "domain": "globalroutesupplychain.com",
   "index": "blocked",
   "reason": "meta robots noindex",
   "http": 200,
   "title": "Coming Soon",
   "words": 13,
   "sitemap": 0,
   "found_by": "existing:email"
  },
  "avail": [
   {
    "d": "globalroutellc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "global-route-supply-chain.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "globalroute.com",
   "grsc.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9912736",
  "name": "ICESS VARIETY SHOP",
  "dba": "",
  "city": "ATLANTA",
  "state": "GA",
  "phone": "6782056356",
  "email": "dameka84@gmail.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "400",
  "add": "20261204",
  "site": null,
  "avail": [
   {
    "d": "icessvarietyshop.com",
    "k": "legal:full"
   },
   {
    "d": "icessvarietyshopllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "icess-variety-shop.com",
    "k": "legal:hyphen"
   },
   {
    "d": "icessvariety.com",
    "k": "legal:first2"
   }
  ],
  "taken": [
   "ivs.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9911102",
  "name": "IRONVOLT TRANSPORT LLC",
  "dba": "",
  "city": "INDIANAPOLIS",
  "state": "IN",
  "phone": "3175601144",
  "email": "ironvolttransport@gmail.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "4",
  "add": "20261207",
  "site": null,
  "avail": [
   {
    "d": "ironvolttransport.com",
    "k": "legal:full"
   },
   {
    "d": "ironvolt-transport.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "ironvolt.com",
   "ironvoltllc.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9904317",
  "name": "LACKEY AND SONS 24-7 DRAIN CLEANING",
  "dba": "",
  "city": "CRANSTON",
  "state": "RI",
  "phone": "4012809095",
  "email": "lackeyandsons@outlook.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "2",
  "add": "20261202",
  "site": null,
  "avail": [
   {
    "d": "lackeyandsons247draincleaning.com",
    "k": "legal:full"
   },
   {
    "d": "ls27dc.com",
    "k": "legal:acronym"
   },
   {
    "d": "lackeyandsons247draincleaningllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "lackey-and-sons-24-7-drain-cleaning.com",
    "k": "legal:hyphen"
   },
   {
    "d": "lackeyand.com",
    "k": "legal:first2"
   }
  ],
  "taken": [],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9900838",
  "name": "LA GIANNA TRANSPORT LLC",
  "dba": "",
  "city": "JAMESTOWN",
  "state": "NC",
  "phone": "3368582464",
  "email": "lagiannatrsp@gmail.com",
  "emailKind": "free",
  "pu": "2",
  "drv": "2",
  "add": "20261202",
  "site": null,
  "avail": [
   {
    "d": "lagiannatransport.com",
    "k": "legal:full"
   },
   {
    "d": "lagiannallc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "la-gianna-transport.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "lagianna.com",
   "lgt.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9900246",
  "name": "ESTRADAS TRANSPORTATION LLC",
  "dba": "",
  "city": "WEST JORDAN",
  "state": "UT",
  "phone": "3854655557",
  "email": "abelestrada1027@gmail.com",
  "emailKind": "free",
  "pu": "3",
  "drv": "2",
  "add": "20261204",
  "site": null,
  "avail": [
   {
    "d": "estradastransportation.com",
    "k": "legal:full"
   },
   {
    "d": "estradasllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "estradas-transportation.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "estradas.com"
  ],
  "dupes": [
   {
    "n": "ESTRADAS TRANSPORTATION LLC",
    "c": "STOCKTON",
    "s": "CA",
    "r": 1.0
   },
   {
    "n": "ESTRADAS TRANSPORT LLC",
    "c": "TURLOCK",
    "s": "CA",
    "r": 0.878
   },
   {
    "n": "ESTRADAS TRANSPORT LLC",
    "c": "AUSTIN",
    "s": "TX",
    "r": 0.878
   }
  ],
  "dupeCount": 3
 },
 {
  "dot": "9899885",
  "name": "SAHAL LOGISTICS LLC",
  "dba": "",
  "city": "MINNEAPOLIS",
  "state": "MN",
  "phone": "6127077666",
  "email": "sahallogisticsmnllc@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "1",
  "add": "20261203",
  "site": {
   "domain": "sahallogistics.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "Sahal Logistics Solutions — Somalia-wide logistics",
   "words": 648,
   "sitemap": 0,
   "found_by": "legal:full"
  },
  "avail": [
   {
    "d": "sahalllc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "sahal-logistics.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "sahal.com"
  ],
  "dupes": [
   {
    "n": "SAHAL LOGISTICS LLC",
    "c": "GRAND PRAIRIE",
    "s": "TX",
    "r": 1.0
   }
  ],
  "dupeCount": 1
 },
 {
  "dot": "9897937",
  "name": "NUNEZ MASONRY , LLC",
  "dba": "",
  "city": "ROGERS",
  "state": "AR",
  "phone": "4796962163",
  "email": "nunezmasonry2965@gmail.com",
  "emailKind": "free",
  "pu": "1",
  "drv": "3",
  "add": "20261203",
  "site": {
   "domain": "nunezmasonry.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "Nunez Masonry",
   "words": 138,
   "sitemap": 2,
   "found_by": "legal:full"
  },
  "avail": [
   {
    "d": "nunez-masonry.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "nunezmasonryllc.com"
  ],
  "dupes": [],
  "dupeCount": 0
 },
 {
  "dot": "9896239",
  "name": "LANEHOUSE LOGISTICS LLC",
  "dba": "",
  "city": "BRANCHBURG",
  "state": "NJ",
  "phone": "4124171714",
  "email": "conrad@lanehouselogistics.com",
  "emailKind": "own",
  "pu": "0",
  "drv": "",
  "add": "20261205",
  "site": {
   "domain": "lanehouselogistics.com",
   "index": "allowed",
   "reason": "no blocking signal",
   "http": 200,
   "title": "Lanehouse Logistics",
   "words": 29,
   "sitemap": 3,
   "found_by": "existing:email"
  },
  "avail": [
   {
    "d": "lanehousellc.com",
    "k": "legal:core+llc"
   },
   {
    "d": "lanehouse-logistics.com",
    "k": "legal:hyphen"
   }
  ],
  "taken": [
   "lanehouse.com"
  ],
  "dupes": [],
  "dupeCount": 0
 }
];
