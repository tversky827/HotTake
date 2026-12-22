/** Drop empty rows and send the shape the server expects. */
export const toLinks = (links: string[]) => links.map((l) => l.trim()).filter(Boolean).map((url) => ({ url }));
