import { createContext } from "react-router";

/** What the server hands to each page: its services and who is signed in. */
export const requestContext = createContext<{ env: Env; me: string | null }>();
