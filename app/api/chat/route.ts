import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";


export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Gemini API key is missing." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const messages = body.messages;

    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.length > 20
    ) {
      return NextResponse.json(
        { error: "Invalid chat messages." },
        { status: 400 }
      );
    }

    const contents = messages.map((message) => {
      if (
        !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        message.content.length > 10000
      ) {
        throw new Error("Invalid message format.");
      }

      return {
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      };
    });

    const ai = new GoogleGenAI({ apiKey });

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents,
      config: {
        systemInstruction:
          "You are MyAI, a helpful AI assistant. Reply clearly and helpfully. You can understand Hindi and English.",
      },
    });

    return NextResponse.json({
      reply: response.text || "I could not generate a response.",
    });

  } catch (error) {
    console.error("AI API error:", error);

    return NextResponse.json(
      { error: "AI response failed. Please try again." },
      { status: 500 }
    );
  }
}