export type StationStatus = "pilot-active" | "demo-ready" | "onboarding" | "coming-soon";

export interface Station {
  slug: string;
  name: string;
  frequency?: string;
  broadcastArea: string;
  sectors: string[];
  status: StationStatus;
  group?: string;
}

export interface Client {
  id: string;
  name: string;
  email: string;
  password: string;
  contact: string;
  contactRole: string;
  phase: string;
  stations: Station[];
}

export const CLIENTS: Client[] = [
  {
    id: "star-broadcasting",
    name: "Star Broadcasting Ltd",
    email: "demo@starbroadcasting.com",
    password: "demo2026",
    contact: "Sean Ashmore",
    contactRole: "Sunshine Radio pilot",
    phase: "Pilot phase — Sunshine Radio active, others onboarding",
    stations: [
      {
        slug: "sunshine-radio",
        name: "Sunshine Radio",
        frequency: "106.8 FM",
        broadcastArea: "Dublin & Greater Dublin",
        sectors: ["Motoring", "Hospitality", "Financial", "Retail", "Health & Fitness"],
        status: "pilot-active",
      },
      {
        slug: "classic-hits-fm",
        name: "Classic Hits FM",
        frequency: "98.9 FM",
        broadcastArea: "South East Ireland",
        sectors: ["Motoring", "Hospitality", "Retail", "Agriculture", "Tourism"],
        status: "onboarding",
      },
      {
        slug: "east-coast-fm",
        name: "East Coast FM",
        frequency: "94.9-96.2 FM",
        broadcastArea: "Co. Wicklow",
        sectors: ["Motoring", "Retail", "Property", "Hospitality", "Tourism"],
        status: "onboarding",
      },
      {
        slug: "galway-bay-fm",
        name: "Galway Bay FM",
        frequency: "95.8 FM",
        broadcastArea: "Galway City & County",
        sectors: ["Motoring", "Hospitality", "Tourism", "Retail", "Education"],
        status: "onboarding",
      },
    ],
  },
  {
    id: "nation-broadcasting",
    name: "Nation Broadcasting Ltd",
    email: "demo@nationradio.com",
    password: "demo2026",
    contact: "Nation Broadcasting",
    contactRole: "Demonstration account",
    phase: "Demonstration — Nation Radio UK set up and ready to explore",
    stations: [
      // Station list taken from public sources. Frequencies are left blank unless confirmed:
      // each station fills in its own details when it comes on board.
      // NATIONAL
      {
        slug: "nation-radio-uk",
        name: "Nation Radio UK",
        frequency: "DAB & Online",
        broadcastArea: "United Kingdom",
        sectors: ["Motoring", "Retail", "Financial Services", "Tourism & Leisure", "Hospitality"],
        status: "demo-ready",
        group: "National",
      },
      // WALES
      { slug: "nation-radio-wales", name: "Nation Radio Wales", broadcastArea: "Wales", sectors: ["Motoring", "Retail", "Hospitality", "Tourism & Leisure", "Property"], status: "coming-soon", group: "Wales" },
      { slug: "bridge-fm", name: "Bridge FM", broadcastArea: "Bridgend", sectors: ["Motoring", "Retail", "Hospitality", "Property", "Health & Wellbeing"], status: "coming-soon", group: "Wales" },
      { slug: "swansea-bay-radio", name: "Swansea Bay Radio", broadcastArea: "Swansea, Neath Port Talbot & South Carmarthenshire", sectors: ["Motoring", "Retail", "Hospitality", "Tourism & Leisure", "Health & Wellbeing"], status: "coming-soon", group: "Wales" },
      { slug: "radio-carmarthenshire", name: "Radio Carmarthenshire", broadcastArea: "Carmarthenshire", sectors: ["Motoring", "Retail", "Tourism & Leisure", "Property", "Education & Training"], status: "coming-soon", group: "Wales" },
      { slug: "radio-pembrokeshire", name: "Radio Pembrokeshire", broadcastArea: "Pembrokeshire", sectors: ["Tourism & Leisure", "Retail", "Hospitality", "Motoring", "Property"], status: "coming-soon", group: "Wales" },
      { slug: "dragon-radio", name: "Dragon Radio", frequency: "DAB", broadcastArea: "Wales", sectors: ["Tourism & Leisure", "Retail", "Hospitality", "Motoring", "General"], status: "coming-soon", group: "Wales" },
      // SCOTLAND
      { slug: "nation-radio-scotland", name: "Nation Radio Scotland", frequency: "96.3 FM", broadcastArea: "West Central Scotland", sectors: ["Motoring", "Retail", "Financial Services", "Tourism & Leisure", "Hospitality"], status: "coming-soon", group: "Scotland" },
      // ENGLAND
      { slug: "nation-radio-north-east", name: "Nation Radio North East", broadcastArea: "North East England", sectors: ["Motoring", "Retail", "Hospitality", "Financial Services", "Property"], status: "coming-soon", group: "England" },
      { slug: "radio-exe", name: "Radio Exe", broadcastArea: "Devon", sectors: ["Tourism & Leisure", "Retail", "Hospitality", "Motoring", "Property"], status: "coming-soon", group: "England" },
      // DIGITAL
      { slug: "nation-80s", name: "Nation 80s", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Retail", "Motoring", "Financial Services", "Hospitality", "General"], status: "coming-soon", group: "Digital" },
      { slug: "nation-90s", name: "Nation 90s", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Retail", "Motoring", "Financial Services", "Hospitality", "General"], status: "coming-soon", group: "Digital" },
      { slug: "nation-00s", name: "Nation 00s", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Retail", "Motoring", "Financial Services", "Hospitality", "General"], status: "coming-soon", group: "Digital" },
      { slug: "nation-hits", name: "Nation Hits", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Retail", "Hospitality", "Motoring", "Health & Wellbeing", "General"], status: "coming-soon", group: "Digital" },
      { slug: "nation-classic-hits", name: "Nation Classic Hits", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Retail", "Motoring", "Financial Services", "Hospitality", "General"], status: "coming-soon", group: "Digital" },
      { slug: "nation-love", name: "Nation Love", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Retail", "Hospitality", "Health & Wellbeing", "Financial Services", "General"], status: "coming-soon", group: "Digital" },
      { slug: "nation-dance", name: "Nation Dance", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Retail", "Hospitality", "Health & Wellbeing", "Motoring", "General"], status: "coming-soon", group: "Digital" },
      { slug: "nation-rocks", name: "Nation Rocks", frequency: "DAB+ & Online", broadcastArea: "National", sectors: ["Motoring", "Retail", "Hospitality", "Financial Services", "General"], status: "coming-soon", group: "Digital" },
    ],
  },
];

export function getClientByEmail(email: string): Client | undefined {
  return CLIENTS.find((c) => c.email === email);
}

export function getClientById(id: string): Client | undefined {
  return CLIENTS.find((c) => c.id === id);
}

export function getStationBySlug(clientId: string, slug: string): Station | undefined {
  const client = getClientById(clientId);
  return client?.stations.find((s) => s.slug === slug);
}

export function getStationGroups(stations: Station[]): Record<string, Station[]> {
  const groups: Record<string, Station[]> = {};
  for (const station of stations) {
    const group = station.group || "Stations";
    if (!groups[group]) groups[group] = [];
    groups[group].push(station);
  }
  return groups;
}

export const STATUS_CONFIG: Record<StationStatus, { label: string; color: string; glow: boolean }> = {
  "pilot-active": { label: "Pilot Active", color: "text-accent", glow: true },
  "demo-ready": { label: "Demo Ready", color: "text-accent", glow: true },
  onboarding: { label: "Onboarding", color: "text-amber-400", glow: false },
  "coming-soon": { label: "Coming Soon", color: "text-text-muted", glow: false },
};
