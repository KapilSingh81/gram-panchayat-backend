const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const toIST = (date) => {
    if (!date) return null;
    const ist = new Date(new Date(date).getTime() + IST_OFFSET_MS);
    return ist.toISOString().replace('T', ' ').replace('Z', '+05:30');
};