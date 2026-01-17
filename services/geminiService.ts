
import { GoogleGenAI, Type } from "@google/genai";
import { User, RecognitionResult } from "../types";

export const recognizeFace = async (
  currentPhoto: string, 
  registeredUsers: User[]
): Promise<RecognitionResult> => {
  if (registeredUsers.length === 0) {
    return { recognized: false, name: '', confidence: 0, wearingMask: false, message: "Empty database." };
  }

  // Initialize right before use per guidelines
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  
  const getBase64Data = (base64: string) => base64.split(',')[1];

  const currentPart = {
    inlineData: {
      mimeType: 'image/jpeg',
      data: getBase64Data(currentPhoto),
    },
  };

  const referenceMetadata = registeredUsers.map(user => `Name: ${user.name}`).join("\n");
  const referencePhotos = registeredUsers.map(user => ({
    inlineData: {
      mimeType: 'image/jpeg',
      data: getBase64Data(user.photo),
    }
  }));

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: [
        {
          parts: [
            { text: "ROLE: Biometric Security Engine. Task: Verify the 'Current Scan' identity against the 'Authorized Database' photos provided below." },
            { text: `AUTHORIZED DATABASE METADATA:\n${referenceMetadata}` },
            ...referencePhotos,
            { text: "INSTRUCTION: Compare the faces. Return JSON identifying the matched person or 'recognized: false'. Also detect if a face mask is being worn." },
            { text: "CURRENT SCAN FOR VERIFICATION:" },
            currentPart
          ]
        }
      ],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            recognized: { type: Type.BOOLEAN },
            name: { type: Type.STRING, description: "The exact name from metadata if matched" },
            confidence: { type: Type.NUMBER, description: "Match score from 0.0 to 1.0" },
            wearingMask: { type: Type.BOOLEAN }
          },
          required: ["recognized", "name", "confidence", "wearingMask"]
        },
      },
    });

    const resultText = response.text;
    if (!resultText) throw new Error("Empty AI Response");
    return JSON.parse(resultText) as RecognitionResult;
  } catch (error) {
    console.error("AI Recognition Error:", error);
    return { recognized: false, name: '', confidence: 0, wearingMask: false };
  }
};
