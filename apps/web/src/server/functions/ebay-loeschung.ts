import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "../middleware.ts";
import { ebayLoeschmeldungen } from "../modules/zahlungsdienstleister/index.ts";

export const getEbayLoeschmeldungen = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(() => ebayLoeschmeldungen());
