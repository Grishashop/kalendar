import test from "node:test";
import assert from "node:assert/strict";
import { contractLabel } from "../lib/moex/contract-label.ts";

test("report keeps the contract code and removes repeated asset descriptions", () => {
  for (const [code, description] of [
    ["MIX-12.26", "Индекс МосБиржи"], ["RTS-12.26", "Индекс РТС"],
    ["Si-12.26", "Курс Доллар – Рубль"], ["Eu-12.26", "Курс Евро – Рубль"],
    ["CNY-12.26", "Курс Юань – Рубль"], ["BR-1.27", "Нефть Brent"],
    ["GOLD-12.26", "Золото"], ["NG-12.26", "Природный газ"],
  ]) {
    assert.equal(contractLabel(code+" "+description), code);
    assert.equal(contractLabel(code), code);
  }
  assert.equal(contractLabel("Курс Доллар – Рубль"), "Фьючерс");
});
