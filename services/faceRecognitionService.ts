
// Replaces geminiService.ts
// Fix: Changed from namespace import to default import to resolve TS errors on 'any' type from esm.sh wildcard declaration
import faceapi from 'https://esm.sh/@vladmandic/face-api';
import { User, RecognitionResult } from "../types";

let modelsLoaded = false;

const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';

export const initModels = async () => {
  if (modelsLoaded) return;
  try {
    // Fix: Property 'nets' is now accessible via 'any' typed default import
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
    modelsLoaded = true;
    console.log("Local AI Models Loaded Successfully");
  } catch (error) {
    console.error("Failed to load local AI models:", error);
    throw new Error("Local AI Initialization Failed. Check internet connection.");
  }
};

const base64ToImage = (base64: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = base64;
  });
};

export const recognizeFaceLocal = async (
  currentPhoto: string, 
  registeredUsers: User[]
): Promise<RecognitionResult> => {
  await initModels();

  const img = await base64ToImage(currentPhoto);
  // Fix: Property 'detectSingleFace' is now accessible
  const detection = await faceapi.detectSingleFace(img)
    .withFaceLandmarks()
    .withFaceDescriptor();

  if (!detection) {
    return { 
      recognized: false, 
      name: '', 
      confidence: 0, 
      wearingMask: false, 
      message: "No face detected in the frame. Ensure good lighting." 
    };
  }

  const currentDescriptor = detection.descriptor;

  if (registeredUsers.length === 0) {
    return { 
      recognized: false, 
      name: '', 
      confidence: 0, 
      wearingMask: false, 
      message: "Neural database is empty.",
      descriptor: Array.from(currentDescriptor)
    };
  }

  // Find the best match using Euclidean distance
  let bestMatch = { name: 'Unknown', distance: 1.0, userId: '' };

  for (const user of registeredUsers) {
    if (!user.descriptor) continue;
    
    // Fix: Property 'euclideanDistance' is now accessible
    const distance = faceapi.euclideanDistance(currentDescriptor, new Float32Array(user.descriptor));
    if (distance < bestMatch.distance) {
      bestMatch = { name: user.name, distance, userId: user.id };
    }
  }

  // Threshold for matching: < 0.6 is generally considered a match for SSD Mobilenet
  const threshold = 0.55;
  const recognized = bestMatch.distance < threshold;
  const confidence = 1 - bestMatch.distance;

  return {
    recognized,
    name: recognized ? bestMatch.name : '',
    confidence: recognized ? confidence : 0,
    wearingMask: false, // face-api.js doesn't natively do mask detection without additional model
    message: recognized ? "Identity Verified" : "Face not found in database",
    descriptor: Array.from(currentDescriptor)
  };
};
