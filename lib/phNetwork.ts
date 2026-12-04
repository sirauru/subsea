import type { IspCarrierId, PhCityId, SubseaCableFaultId } from "@/types/telemetry";

export interface PhCarrierMeta {
    id: IspCarrierId;
    name: string;
    peeringNote: string;
    primaryCables: string;
    manilaOffsetMs: number;
    cebuOffsetMs: number;
    davaoOffsetMs: number;
    faultPenaltyMs: Record<SubseaCableFaultId, number>;
}

export interface PhCityMeta {
    id: PhCityId;
    city: string;
    islandGroup: string;
    backhaulNote: string;
}

export interface SubseaCableMeta {
    id: SubseaCableFaultId;
    name: string;
    shortName: string;
    corridor: string;
    capacity: string;
    landings: string;
    impactSummary: string;
    reroutePath: string;
}

export const PH_CARRIERS: PhCarrierMeta[] = [
    {
        id: "pldt",
        name: "PLDT",
        peeringNote: "VITRO Makati -> Nasugbu CLS",
        primaryCables: "AAG / ASE / Jupiter",
        manilaOffsetMs: 0,
        cebuOffsetMs: 22,
        davaoOffsetMs: 36,
        faultPenaltyMs: { nominal: 0, aag: 46, sjc: 18, seamewe: 19 },
    },
    {
        id: "globe",
        name: "Globe",
        peeringNote: "GIX Manila -> Batangas CLS",
        primaryCables: "SJC / SEA-US / TGN-IA",
        manilaOffsetMs: 5,
        cebuOffsetMs: 26,
        davaoOffsetMs: 42,
        faultPenaltyMs: { nominal: 0, aag: 29, sjc: 44, seamewe: 22 },
    },
    {
        id: "converge",
        name: "Converge",
        peeringNote: "Pasig Core -> La Union / Daet",
        primaryCables: "Bifrost / Keppel / C2C",
        manilaOffsetMs: 3,
        cebuOffsetMs: 24,
        davaoOffsetMs: 39,
        faultPenaltyMs: { nominal: 0, aag: 21, sjc: 28, seamewe: 15 },
    },
    {
        id: "dito",
        name: "DITO",
        peeringNote: "Alabang 5G SA -> Domestic Core",
        primaryCables: "Converge / Telstra Transit",
        manilaOffsetMs: 11,
        cebuOffsetMs: 32,
        davaoOffsetMs: 47,
        faultPenaltyMs: { nominal: 0, aag: 38, sjc: 34, seamewe: 24 },
    },
];

export const PH_CITIES: PhCityMeta[] = [
    {
        id: "manila",
        city: "Manila",
        islandGroup: "Luzon",
        backhaulNote: "Direct international CLS landing",
    },
    {
        id: "cebu",
        city: "Cebu",
        islandGroup: "Visayas",
        backhaulNote: "+22–26ms Luzon-Visayas DFON hop",
    },
    {
        id: "davao",
        city: "Davao",
        islandGroup: "Mindanao",
        backhaulNote: "+36–47ms Visayas-Mindanao ring",
    },
];

export const SUBSEA_CABLES: SubseaCableMeta[] = [
    {
        id: "nominal",
        name: "All Subsea Systems Nominal",
        shortName: "All Nominal",
        corridor: "Luzon -> HK / SIN / TYO / US-West",
        capacity: "100% Path Redundancy",
        landings: "Nasugbu · La Union · Daet · Baler",
        impactSummary: "Primary subsea trunks active without packet reroute penalties.",
        reroutePath: "Direct Nasugbu / Batangas CLS -> Target PoP",
    },
    {
        id: "aag",
        name: "AAG (Asia-America Gateway)",
        shortName: "AAG Break",
        corridor: "Philippines -> Hong Kong / Singapore / US-West",
        capacity: "20 Tbps Trunk Impaired",
        landings: "La Union -> Lantau HK -> Changi SG",
        impactSummary:
            "Shunt fault off Luzon forces PLDT/DITO traffic onto congested alternate rings (+21ms to +46ms).",
        reroutePath: "Rerouted via TGN-IA / Taiwan EAC-C2C -> Target PoP",
    },
    {
        id: "sjc",
        name: "SJC (South-East Asia Japan Cable)",
        shortName: "SJC Break",
        corridor: "Nasugbu -> Singapore / Hong Kong / Chikura",
        capacity: "28 Tbps Express Impaired",
        landings: "Nasugbu PH -> Chung Hom Kok -> Tuas SG",
        impactSummary:
            "Direct Batangas-to-Singapore low-latency fiber severed; Globe & Converge take +28ms to +44ms hit.",
        reroutePath: "Rerouted via Northern Luzon -> Hong Kong -> SG",
    },
    {
        id: "seamewe",
        name: "SEA-ME-WE (Westbound Corridor)",
        shortName: "SEA-ME-WE Break",
        corridor: "Singapore -> Jakarta -> Mumbai -> Europe",
        capacity: "40+ Tbps Westbound Impaired",
        landings: "Tuas SG -> Jakarta -> Mumbai -> Marseille",
        impactSummary:
            "West-bound transit congests Singapore IX peering (+15ms to +24ms PH spillover, +55ms to Mumbai).",
        reroutePath: "Rerouted via Trans-Pacific / Australia INDIGO",
    },
];

/*
 * DOCU: Computes the latency from a Philippine city on one carrier, including the active cable fault penalty
 * @param {number} baseManilaMs - Latency from Manila to the target in milliseconds
 * @param {IspCarrierId} carrierId - Carrier to compute for
 * @param {PhCityId} cityId - City to compute for
 * @param {SubseaCableFaultId} faultId - Active cable fault, or nominal
 * @param {boolean} isMumbaiOrWest - Adds the westbound penalty on a SEA-ME-WE fault
 * @returns {number} - Rounded latency in milliseconds, minimum 4
 *
 */
export function computeIspCityLatencyMs(
    baseManilaMs: number,
    carrierId: IspCarrierId,
    cityId: PhCityId,
    faultId: SubseaCableFaultId,
    isMumbaiOrWest = false
): number {
    const carrier = PH_CARRIERS.find((c) => c.id === carrierId) ?? PH_CARRIERS[0];
    const cityOffset =
        cityId === "manila"
            ? carrier.manilaOffsetMs
            : cityId === "cebu"
              ? carrier.cebuOffsetMs
              : carrier.davaoOffsetMs;
    const cablePenalty =
        carrier.faultPenaltyMs[faultId] + (faultId === "seamewe" && isMumbaiOrWest ? 36 : 0);

    return Math.round(Math.max(4, baseManilaMs + cityOffset + cablePenalty));
}