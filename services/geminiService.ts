
import { GoogleGenAI, Type } from "@google/genai";
import { User, RecognitionResult } from "../types";

export const recognizeFace = async (
  currentPhoto: string, 
  registeredUsers: User[]
): Promise<RecognitionResult> => {
  if (registeredUsers.length === 0) {
    return { recognized: false, name: '', confidence: 0, wearingMask: false, message: "No registered users in database." };
  }

  // Always fetch key at runtime to catch browser-selected keys
  const apiKey = (window as any).process?.env?.API_KEY;
  if (!apiKey) {
    throw new Error("Missing API Key. Please click 'Configure' to set your Biometric Key.");
  }

  // Initialize right before use per guidelines
  const ai = new GoogleGenAI({ apiKey });
  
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
            { text: "ROLE: Biometric Facial Comparison Engine. Your task is to compare the 'CURRENT SCAN' face against the faces in the 'AUTHORIZED DATABASE'." },
            { text: `AUTHORIZED DATABASE METADATA:\n${referenceMetadata}` },
            ...referencePhotos,
            { text: "INSTRUCTIONS:\n1. Compare features precisely.\n2. If a match is found, return that name.\n3. If no match is found, explain why in the 'message' field (e.g., 'Unknown Face', 'Blurry Image').\n4. Confidence should be 0.0 to 1.0." },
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
            name: { type: Type.STRING, description: "The exact name from metadata if matched, else empty string." },
            confidence: { type: Type.NUMBER, description: "Confidence score (0 to 1)." },
            wearingMask: { type: Type.BOOLEAN, description: "Whether the subject is wearing a mask." },
            message: { type: Type.STRING, description: "Reason for failure or successful match details." }
          },
          required: ["recognized", "name", "confidence", "wearingMask", "message"]
        },
      },
    });

    const resultText = response.text;
    if (!resultText) throw new Error("AI returned empty content.");
    return JSON.parse(resultText) as RecognitionResult;
  } catch (error: any) {
    console.error("AI Recognition Error:", error);
    // Throw descriptive errors to be caught by the UI
    throw new Error(error?.message || "Internal Biometric Processing Error");
  }
};
