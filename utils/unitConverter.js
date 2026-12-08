import { randomUUID } from "crypto";

export const CROP_CATEGORIES = [
    "GRAINS",
    "VEGETABLES",
    "FRUITS",
    "PULSES",
    "SPICES",
    "OILSEEDS",
    "DAIRY",
    "ORGANIC_FERTILIZER",
    "OTHER",
];

export const CROP_UNITS = [
    "KG",
    "G",
    "QUINTAL",
    "TON",
    "LITER",
    "ML",
    "PIECE",
    "DOZEN",
    "BUNCH",
];

export const QUALITY_GRADES = ["PREMIUM", "GRADE_A", "STANDARD"];

const UNIT_ALIASES = {
    KG: "KG",
    KGS: "KG",
    KILO: "KG",
    KILOGRAM: "KG",
    KILOGRAMS: "KG",
    KM: "KG",
    G: "G",
    GM: "G",
    GMS: "G",
    GRAM: "G",
    GRAMS: "G",
    QUINTAL: "QUINTAL",
    QUINTALS: "QUINTAL",
    QUENTEL: "QUINTAL",
    QTL: "QUINTAL",
    TON: "TON",
    TONS: "TON",
    TONNE: "TON",
    TONNES: "TON",
    TEN: "TON",
    LITER: "LITER",
    LITERS: "LITER",
    LITRE: "LITER",
    LITRES: "LITER",
    LTR: "LITER",
    ML: "ML",
    PIECE: "PIECE",
    PIECES: "PIECE",
    PC: "PIECE",
    PCS: "PIECE",
    DOZEN: "DOZEN",
    DOZENS: "DOZEN",
    DZ: "DOZEN",
    BUNCH: "BUNCH",
    BUNCHES: "BUNCH",
};

const UNIT_META = {
    G: { family: "WEIGHT", factorToBase: 0.001, label: "g" },
    KG: { family: "WEIGHT", factorToBase: 1, label: "kg" },
    QUINTAL: { family: "WEIGHT", factorToBase: 100, label: "Quintal" },
    TON: { family: "WEIGHT", factorToBase: 1000, label: "Ton" },
    ML: { family: "VOLUME", factorToBase: 0.001, label: "ml" },
    LITER: { family: "VOLUME", factorToBase: 1, label: "Liter" },
    PIECE: { family: "COUNT", factorToBase: 1, label: "Piece" },
    DOZEN: { family: "COUNT", factorToBase: 12, label: "Dozen" },
    BUNCH: { family: "BUNCH", factorToBase: 1, label: "Bunch" },
};

export const normalizeCropUnit = (rawUnit) => {
    if (typeof rawUnit !== "string") return null;
    const key = rawUnit.trim().toUpperCase();
    return UNIT_ALIASES[key] || null;
};

export const getUnitMeta = (unit) => UNIT_META[unit] || null;

export const getUnitLabel = (unit) => UNIT_META[unit]?.label || unit;

export const areUnitsCompatible = (unitA, unitB) => {
    const metaA = UNIT_META[unitA];
    const metaB = UNIT_META[unitB];
    return Boolean(metaA && metaB && metaA.family === metaB.family);
};

export const convertUnitQuantity = (quantity, fromUnit, toUnit) => {
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty < 0) return null;
    const fromMeta = UNIT_META[fromUnit];
    const toMeta = UNIT_META[toUnit];
    if (!fromMeta || !toMeta || fromMeta.family !== toMeta.family) return null;
    return Number(((qty * fromMeta.factorToBase) / toMeta.factorToBase).toFixed(4));
};

export const validateAndNormalizePriceTiers = (rawTiers, stockUnit) => {
    let parsed = rawTiers;
    if (typeof rawTiers === "string") {
        try {
            parsed = JSON.parse(rawTiers);
        } catch {
            return { error: "priceTiers must be a valid JSON array" };
        }
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
        return { error: "At least one pack/price tier is required (e.g., 5 kg - ₹10)" };
    }

    const tiers = [];
    for (let i = 0; i < parsed.length; i++) {
        const tier = parsed[i];
        if (!tier || typeof tier !== "object") {
            return { error: `Invalid price tier at position ${i + 1}` };
        }
        const quantity = Number(tier.quantity);
        if (!Number.isFinite(quantity) || quantity <= 0) {
            return { error: `Pack quantity must be greater than 0 at tier ${i + 1}` };
        }
        const unit = normalizeCropUnit(tier.unit || stockUnit);
        if (!unit) {
            return { error: `Invalid pack unit at tier ${i + 1}` };
        }
        if (!areUnitsCompatible(unit, stockUnit)) {
            return {
                error: `Pack unit "${unit}" at tier ${i + 1} is not compatible with stock unit "${stockUnit}"`,
            };
        }
        const price = Number(tier.price);
        if (!Number.isFinite(price) || price <= 0) {
            return { error: `Price must be greater than 0 at tier ${i + 1}` };
        }
        const mrpRaw = tier.mrp !== undefined && tier.mrp !== null && tier.mrp !== "" ? Number(tier.mrp) : null;
        if (mrpRaw !== null && (!Number.isFinite(mrpRaw) || mrpRaw < price)) {
            return { error: `MRP must be greater than or equal to selling price at tier ${i + 1}` };
        }
        const label =
            typeof tier.label === "string" && tier.label.trim()
                ? tier.label.trim()
                : `${quantity} ${getUnitLabel(unit)}`;

        tiers.push({
            id: typeof tier.id === "string" && tier.id.trim() ? tier.id.trim() : randomUUID(),
            label,
            quantity: Number(quantity.toFixed(3)),
            unit,
            price: Number(price.toFixed(2)),
            mrp: mrpRaw !== null ? Number(mrpRaw.toFixed(2)) : null,
        });
    }

    return { tiers };
};
