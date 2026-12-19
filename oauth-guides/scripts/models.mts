// Lists the Gemini models your key can use for text generation: `npm run gemini:models`
import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const current = process.env.GEMINI_MODEL;
const pager = await ai.models.list();
const names: string[] = [];
for await (const m of pager) {
  if (m.supportedActions?.includes("generateContent")) names.push(m.name?.replace(/^models\//, "") ?? "");
}
for (const n of names.sort()) console.log(`${n === current ? "→" : " "} ${n}`);
if (current && !names.includes(current)) console.log(`\nGEMINI_MODEL="${current}" is not in this list.`);
