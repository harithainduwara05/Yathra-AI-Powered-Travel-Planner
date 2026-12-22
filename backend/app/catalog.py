"""Fixed lists the app validates against: destinations and preference options.

Destinations live here (not in the DB) until the partner/places database is built.
`image` is a path served by the frontend (public/images); None means no photo yet.
"""

DESTINATIONS = [
    {"slug": "colombo", "name": "Colombo", "province": "Western", "lat": 6.9271, "lon": 79.8612,
     "image": None, "tags": ["culture", "food", "history"]},
    {"slug": "negombo", "name": "Negombo", "province": "Western", "lat": 7.2083, "lon": 79.8358,
     "image": None, "tags": ["beach", "food", "relaxation"]},
    {"slug": "kandy", "name": "Kandy", "province": "Central", "lat": 7.2906, "lon": 80.6337,
     "image": "/images/kandy.jpg", "tags": ["culture", "history", "nature"]},
    {"slug": "sigiriya", "name": "Sigiriya", "province": "Central", "lat": 7.9570, "lon": 80.7603,
     "image": "/images/sigiriya.jpg", "tags": ["history", "hiking", "photography"]},
    {"slug": "dambulla", "name": "Dambulla", "province": "Central", "lat": 7.8567, "lon": 80.6490,
     "image": None, "tags": ["history", "culture"]},
    {"slug": "anuradhapura", "name": "Anuradhapura", "province": "North Central", "lat": 8.3114, "lon": 80.4037,
     "image": None, "tags": ["history", "culture"]},
    {"slug": "polonnaruwa", "name": "Polonnaruwa", "province": "North Central", "lat": 7.9403, "lon": 81.0188,
     "image": None, "tags": ["history", "culture", "photography"]},
    {"slug": "trincomalee", "name": "Trincomalee", "province": "Eastern", "lat": 8.5874, "lon": 81.2152,
     "image": None, "tags": ["beach", "wildlife", "relaxation"]},
    {"slug": "arugam-bay", "name": "Arugam Bay", "province": "Eastern", "lat": 6.8406, "lon": 81.8368,
     "image": None, "tags": ["beach", "adventure"]},
    {"slug": "jaffna", "name": "Jaffna", "province": "Northern", "lat": 9.6615, "lon": 80.0255,
     "image": None, "tags": ["culture", "food", "history"]},
    {"slug": "nuwara-eliya", "name": "Nuwara Eliya", "province": "Central", "lat": 6.9497, "lon": 80.7891,
     "image": "/images/nuwara-eliya.jpg", "tags": ["nature", "hiking", "relaxation"]},
    {"slug": "ella", "name": "Ella", "province": "Uva", "lat": 6.8667, "lon": 81.0466,
     "image": "/images/ella.jpg", "tags": ["hiking", "nature", "photography"]},
    {"slug": "yala", "name": "Yala", "province": "Southern", "lat": 6.3725, "lon": 81.5185,
     "image": None, "tags": ["wildlife", "adventure", "photography"]},
    {"slug": "mirissa", "name": "Mirissa", "province": "Southern", "lat": 5.9483, "lon": 80.4716,
     "image": "/images/mirissa.jpg", "tags": ["beach", "wildlife", "relaxation"]},
    {"slug": "galle", "name": "Galle", "province": "Southern", "lat": 6.0329, "lon": 80.2168,
     "image": "/images/galle.jpg", "tags": ["history", "beach", "food"]},
    {"slug": "bentota", "name": "Bentota", "province": "Southern", "lat": 6.4210, "lon": 79.9980,
     "image": None, "tags": ["beach", "adventure", "relaxation"]},
]

DESTINATION_BY_SLUG = {d["slug"]: d for d in DESTINATIONS}

INTERESTS = ["beach", "culture", "history", "nature", "wildlife", "hiking", "food", "adventure",
             "relaxation", "photography"]
TRAVEL_STYLES = ["budget", "comfort", "luxury"]
LANGUAGES = ["en", "si", "ta"]
TRANSPORT_MODES = ["private_vehicle", "public_transport", "train", "mixed"]
TRIP_STATUSES = ["draft", "planned"]

# ---- Partner services ----
# group: which part of a trip plan the category fills (see planner/partners.py)
# units: how a price may be charged. night = per room, day = per vehicle, person = per head, group = per group
PARTNER_CATEGORIES = {
    "accommodation": {"group": "stay", "units": ["night"]},
    "restaurant": {"group": "food", "units": ["person"]},
    "vehicle": {"group": "vehicle", "units": ["day"]},
    "guide": {"group": "experience", "units": ["group", "person"]},
    "activity": {"group": "experience", "units": ["person", "group"]},
    "wellness": {"group": "experience", "units": ["person"]},
    "photography": {"group": "experience", "units": ["group"]},
}
PARTNER_FEATURES = [
    "wifi", "air_conditioning", "hot_water", "parking", "pool", "breakfast", "kitchen", "scenic_view",
    "family_friendly", "wheelchair_access", "pet_friendly",
    "sri_lankan", "western", "seafood", "vegetarian", "vegan", "halal",
    "driver_included", "fuel_included", "insurance", "luggage_space",
    "equipment_included", "pickup", "meals_included", "licensed_guide",
]
PARTNER_LANGUAGES = ["en", "si", "ta", "de", "fr", "ru", "zh", "ja", "hi"]
