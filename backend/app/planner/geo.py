"""Static travel knowledge the planner needs: province names, terrain, expressways, highlights.

Everything here is a stand-in until real sources exist (Google Maps for roads, the partner
database for places). Keep the facts conservative: they feed a cost model and a travel plan.
"""

import math

from ..catalog import DESTINATION_BY_SLUG

# catalog.py uses display names; the budget model was trained with underscores
MODEL_PROVINCE = {
    "Western": "Western", "Central": "Central", "Southern": "Southern", "Uva": "Uva",
    "Northern": "Northern", "Eastern": "Eastern", "North Central": "North_Central",
    "North Western": "North_Western", "Sabaragamuwa": "Sabaragamuwa",
}

# Road character around each destination (a budget model input: hill roads burn more fuel)
TERRAIN = {
    "colombo": "Flat_Urban",
    "negombo": "Coastal_Highway", "galle": "Coastal_Highway", "mirissa": "Coastal_Highway",
    "bentota": "Coastal_Highway", "trincomalee": "Coastal_Highway", "arugam-bay": "Coastal_Highway",
    "kandy": "Hill_Country", "nuwara-eliya": "Hill_Country", "ella": "Hill_Country",
    "sigiriya": "Rural_Mixed", "dambulla": "Rural_Mixed", "anuradhapura": "Rural_Mixed",
    "polonnaruwa": "Rural_Mixed", "yala": "Rural_Mixed", "jaffna": "Rural_Mixed",
}

# Average speeds (km/h) on ordinary roads into each terrain, and on expressways
SPEED_KMH = {"Flat_Urban": 30, "Coastal_Highway": 45, "Hill_Country": 35, "Rural_Mixed": 50}
EXPRESSWAY_KMH = 80
# Road distance ÷ straight-line distance; winding hill roads are much longer than the crow flies
ROAD_FACTOR = {"Flat_Urban": 1.3, "Coastal_Highway": 1.3, "Hill_Country": 1.5, "Rural_Mixed": 1.3}


def place(slug: str) -> dict:
    return DESTINATION_BY_SLUG[slug]


def model_province(slug: str) -> str:
    return MODEL_PROVINCE[place(slug)["province"]]


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    lat1, lon1, lat2, lon2 = map(math.radians, (lat1, lon1, lat2, lon2))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def haversine_km(a: str, b: str) -> float:
    p, q = place(a), place(b)
    return distance_km(p["lat"], p["lon"], q["lat"], q["lon"])


def expressway_km(a: str, b: str, road_km: float) -> float:
    """Rough expressway share of a leg in the mock router (Google gives the real figure).

    E01 Southern (Colombo–Galle–Matara–Hambantota), E03 Katunayake (Colombo–Negombo/airport),
    E04 Central (Kadawatha–Kurunegala section, used towards the Cultural Triangle and the north).
    """
    pa, pb = place(a)["province"], place(b)["province"]
    pair = {pa, pb}
    if pair == {"Western", "Southern"}:
        return round(min(road_km * 0.8, 125), 1)
    if {a, b} == {"colombo", "negombo"}:
        return 25.0
    north = {"North Central", "Northern"}
    if "Western" in pair and (pair & north or {a, b} & {"sigiriya", "dambulla"}):
        return round(min(road_km * 0.4, 75), 1)
    return 0.0


# A few well-known things to do per destination; indoor=True still works on a rainy day.
HIGHLIGHTS = {
    "colombo": [("Gangaramaya Temple", "culture", True), ("National Museum", "history", True),
                ("Galle Face Green at sunset", "relaxation", False), ("Pettah market food walk", "food", False)],
    "negombo": [("Negombo beach", "beach", False), ("Dutch canal boat ride", "nature", False),
                ("Fish market at dawn", "food", False), ("St. Mary's Church", "culture", True)],
    "kandy": [("Temple of the Tooth", "culture", True), ("Royal Botanical Gardens, Peradeniya", "nature", False),
              ("Kandyan dance show", "culture", True), ("Kandy Lake walk", "relaxation", False)],
    "sigiriya": [("Sigiriya Lion Rock climb", "history", False), ("Pidurangala Rock at sunrise", "hiking", False),
                 ("Village tour and lunch", "food", False), ("Sigiriya Museum", "history", True)],
    "dambulla": [("Dambulla Cave Temple", "history", True), ("Golden Temple", "culture", True),
                 ("Dambulla produce market", "food", False)],
    "anuradhapura": [("Sri Maha Bodhi", "culture", False), ("Ruwanwelisaya stupa", "history", False),
                     ("Archaeological Museum", "history", True), ("Mihintale", "hiking", False)],
    "polonnaruwa": [("Ancient city by bicycle", "history", False), ("Gal Vihara rock statues", "culture", False),
                    ("Polonnaruwa Museum", "history", True), ("Minneriya elephant safari", "wildlife", False)],
    "trincomalee": [("Nilaveli beach", "beach", False), ("Pigeon Island snorkelling", "wildlife", False),
                    ("Koneswaram Temple", "culture", True), ("Fort Frederick", "history", False)],
    "arugam-bay": [("Surf lesson at Main Point", "adventure", False), ("Kumana National Park", "wildlife", False),
                   ("Elephant Rock sunset", "photography", False), ("Muhudu Maha Viharaya", "culture", True)],
    "jaffna": [("Nallur Kandaswamy Temple", "culture", True), ("Jaffna Fort", "history", False),
               ("Jaffna crab curry", "food", True), ("Casuarina beach", "beach", False)],
    "nuwara-eliya": [("Tea factory tour", "culture", True), ("Gregory Lake", "relaxation", False),
                     ("Horton Plains and World's End", "hiking", False), ("Victoria Park", "nature", False)],
    "ella": [("Nine Arches Bridge", "photography", False), ("Little Adam's Peak", "hiking", False),
             ("Ella Rock hike", "hiking", False), ("Cooking class", "food", True)],
    "yala": [("Yala safari (leopards)", "wildlife", False), ("Sithulpawwa rock temple", "culture", False),
             ("Kirinda beach", "beach", False)],
    "mirissa": [("Whale watching", "wildlife", False), ("Coconut Tree Hill", "photography", False),
                ("Secret beach", "beach", False), ("Seafood dinner on the beach", "food", True)],
    "galle": [("Galle Fort walls walk", "history", False), ("Maritime Museum", "history", True),
              ("Unawatuna beach", "beach", False), ("Fort cafés and boutiques", "food", True)],
    "bentota": [("Madu river safari", "nature", False), ("Water sports", "adventure", False),
                ("Brief Garden", "nature", False), ("Turtle hatchery, Kosgoda", "wildlife", True)],
}
