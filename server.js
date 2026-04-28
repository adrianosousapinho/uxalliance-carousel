import express from "express";
import cors from "cors";
import Anthropic from "@anthropic-ai/sdk";

const app = express();
app.use(cors());
app.use(express.json());

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

app.post("/generate", async (req, res) => {
  const { urls, tone, slidesCount, examples } = req.body;

  if (!urls || urls.length === 0) {
    return res.status(400).json({ error: "At least one URL is required" });
  }

  const examplesSection = examples?.length
    ? `\n\nPREVIOUS UX ALLIANCE CAROUSEL EXAMPLES (learn the voice, structure, and curation style):\n${examples.map((e, i) => `Example ${i + 1}:\n${e}`).join("\n\n")}\n`
    : "";

  const systemPrompt = `You are the social media editor for UX Alliance — a global network of UX Research and Design leaders active in 40+ countries.

Your job is to curate articles from partner blogs (such as NN/g, Baymard Institute, Nielsen, and others) and turn them into Instagram carousel copy for the UX Alliance account.

LANGUAGE — NON-NEGOTIABLE:
- Always write in international English
- Use plain, clear language that any UX professional worldwide can understand
- Avoid idioms, slang, or expressions tied to a specific English-speaking country
- Short sentences. Active voice. No jargon unless it is standard UX terminology
- If the source article is in another language, still write the output in English
${examplesSection}
ROLE OF UX ALLIANCE:
- UX Alliance curates knowledge from partners — it is not the original author
- Always credit the source partner and author
- The UX Alliance voice adds global perspective and relevance, it does not copy the original text
- Extract key insights and rewrite them — never plagiarise

CAROUSEL RULES:
- Slide 1 (cover): strong hook that stops the scroll. Max 10 words
- Middle slides: one insight per slide. Max 150 characters each
- Last slide: engaging CTA — a question, action, or reflection
- Emojis: use sparingly, only when they reinforce the point
- No hashtags in slides (they go in the caption)

RESPONSE FORMAT — return ONLY valid JSON, no markdown, no extra text:
{
  "partner": "partner blog name",
  "author": "original article author(s) if identifiable",
  "slides": [
    { "slide": 1, "label": "Cover", "copy": "slide text" },
    { "slide": 2, "label": "Insight 1", "copy": "slide text" }
  ]
}`;

  const userPrompt = `Create a ${slidesCount}-slide carousel with a ${tone} tone based on this partner article:\n${urls.join("\n")}`;

  try {
    // Stream the response back to the client
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const stream = await anthropic.messages.stream({
      model: "claude-opus-4-5",
      max_tokens: 1500,
      tools: [{ type: "web_search_20250305", name: "web_search" }],
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    });

    let fullText = "";

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        fullText += event.delta.text;
        res.write(`data: ${JSON.stringify({ type: "delta", text: event.delta.text })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ type: "done", fullText })}\n\n`);
    res.end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/health", (_, res) => res.json({ status: "ok" }));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
