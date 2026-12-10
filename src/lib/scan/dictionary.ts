import "server-only";
import { makeDictionary, type Dictionary } from "./cleanup";

/** General academic words and British spellings the base list lacks. Not specific to any one document. */
const SUPPLEMENT = [
  "behaviour", "behaviours", "behavioural", "colour", "favour", "neighbour", "neighbourhood", "organisation", "organisations", "programme", "centre", "labour", "honour", "analyse", "realise", "recognise", "emphasise", "criticise", "globalisation", "urbanisation",
  "globalization", "urbanization", "organization", "organizations", "biodiversity", "sustainability", "infrastructure", "infrastructures", "livelihood", "livelihoods", "emissions", "emission", "socioeconomic", "demographic", "demographics", "stakeholder", "stakeholders", "policymaker", "policymakers",
  "ecosystem", "ecosystems", "recycling", "recyclable", "renewable", "renewables", "fishermen", "fisherman", "wildlife", "wildfires", "wildfire", "microplastics", "carbon", "mitigation", "adaptation", "resilience", "vulnerability", "marginalized", "marginalised",
];

let cached: Promise<Dictionary> | null = null;

/** The word list, loaded on first use and kept for the life of the server instance. */
export const getDictionary = () => (cached ??= import("./words-en.json").then((m) => makeDictionary(m.default as string[], SUPPLEMENT)));
