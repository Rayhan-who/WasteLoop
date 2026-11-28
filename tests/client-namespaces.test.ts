import { describe, it } from "node:test";
import assert from "node:assert/strict";
import en from "../src/messages/en.json" with { type: "json" };
import { CLIENT_NAMESPACES } from "@/i18n/client-namespaces";
import { clientNamespaces } from "./support/client-namespaces";

describe("messages sent to the browser", () => {
  const { namespaces } = clientNamespaces();

  it("include every namespace that browser code reads", () => {
    const missing = [...namespaces].filter((ns) => !(CLIENT_NAMESPACES as readonly string[]).includes(ns));
    assert.deepEqual(missing, [], "add these to src/i18n/client-namespaces.ts");
  });

  it("list only namespaces that exist", () => {
    const unknown = CLIENT_NAMESPACES.filter((ns) => !(ns in en));
    assert.deepEqual(unknown, []);
  });
});
