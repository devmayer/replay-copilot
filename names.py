"""What Rocket League calls its playlists and maps, in plain words."""

PLAYLISTS = {
    1: "Casual Duel", 2: "Casual Doubles", 3: "Casual Standard", 4: "Casual Chaos",
    6: "Private", 10: "Ranked Duel", 11: "Ranked Doubles", 13: "Ranked Standard",
    27: "Ranked Hoops", 28: "Ranked Rumble", 29: "Ranked Dropshot", 30: "Ranked Snow Day",
    34: "Tournament",
}
MAPS = {
    "cs": "Champions Field", "stadium": "DFH Stadium", "eurostadium": "Mannfield",
    "park": "Beckwith Park", "trainstation": "Urban Central", "utopiastadium": "Utopia Coliseum",
    "underwater": "AquaDome", "wasteland": "Wasteland", "neotokyo": "Neo Tokyo", "farm": "Farmstead",
    "street": "Sovereign Heights", "mall": "Boostfield Mall", "uf": "Futura Garden",
    "ff": "Estadio Vida", "paname": "Parc de Paris", "chn": "Forbidden Temple",
    "hoopsstadium": "Dunk House", "hoopsstreet": "The Block", "beach": "Salty Shores",
    "music": "Neon Fields", "arc": "Starbase ARC", "woods": "Drift Woods", "outlaw": "Deadeye Canyon",
}
VARIANTS = {"night": "Night", "day": "Day", "dusk": "Dusk", "dawn": "Dawn", "rainy": "Stormy",
            "foggy": "Stormy", "snownight": "Snowy", "lux": "Gilded", "arcade": "Arcade", "10a": "10th Anniversary"}


def map_name(raw):
    parts = [p for p in (raw or "").lower().split("_") if p not in ("p", "grs", "standard")]
    if not parts:
        return "Unknown"
    if parts[:2] == ["labs", "4v4"]:  # the 4v4 arenas are called things like Labs_4v4_Arena15_EuroStadium_Night_P
        look = [VARIANTS.get(p) or MAPS.get(p) or p.title() for p in parts[3:]]
        return f"4v4 Arena ({', '.join(look)})" if look else "4v4 Arena"
    base = MAPS.get(parts[0], raw)
    extra = [VARIANTS[p] for p in parts[1:] if p in VARIANTS]
    return f"{base} ({', '.join(extra)})" if extra else base
