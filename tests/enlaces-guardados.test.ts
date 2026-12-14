import { describe, expect, it } from "vitest";
import { esquemaUrlHttps, hrefSeguro } from "@/lib/enlaces/guardados";

// Un enlace guardado se pinta como `<a href>`: `javascript:` corre al hacer clic (XSS guardado).
const PELIGROSOS = ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "file:///etc/passwd"];

describe("esquemaUrlHttps", () => {
  it("rechaza todo esquema que no sea https y acepta https", () => {
    // Mayúsculas, controles al inicio o dentro del esquema, sin esquema, otro esquema, credenciales y una URL desmedida.
    const otros = ["JavaScript:alert(1)", "\u0000javascript:alert(1)", "java\nscript:alert(1)", "vbscript:msgbox(1)", "//evil.com",
      "\u0000https://ejemplo.com", "https://ejemplo.com@otro.com", `https://ejemplo.com/${"a".repeat(2000)}`];
    for (const enlace of [...PELIGROSOS, ...otros, "http://ejemplo.com/x"]) {
      expect(esquemaUrlHttps().safeParse(enlace).success, enlace).toBe(false);
    }
    expect(esquemaUrlHttps().parse(" https://meet.example.com/cita ")).toBe("https://meet.example.com/cita");
  });
});

describe("hrefSeguro", () => {
  it("no da href a un enlace guardado con esquema peligroso y sí a uno web", () => {
    for (const enlace of [...PELIGROSOS, " JavaScript:alert(1)"]) expect(hrefSeguro(enlace), enlace).toBeUndefined();
    expect(hrefSeguro("https://grain.com/share/recording/x")).toBe("https://grain.com/share/recording/x");
    expect(hrefSeguro("http://ejemplo.com")).toBe("http://ejemplo.com");
  });
});
