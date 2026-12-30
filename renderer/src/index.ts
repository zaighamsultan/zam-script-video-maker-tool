// Remotion CLI کا entry point:  npx remotion render src/remotion/index.ts ZamVideo out.mp4
import { registerRoot } from "remotion";
import { RemotionRoot } from "./Root";

registerRoot(RemotionRoot);
