/**
 * Smoke test of HaDriver against a REAL Home Assistant. Read-only unless HA_SET is given.
 *   HA_URL=http://homeassistant.local:8123 HA_TOKEN=<long-lived token> npm run ha:smoke
 *   ... HA_ENTITY=climate.ac_kamar          also read that entity's mapped state and watch for a pushed update
 *   ... HA_ENTITY=climate.ac_kamar HA_SET=24  also set the target temperature (this really moves the AC setpoint)
 * Needs Node >= 22 (global WebSocket). The token is never printed.
 */
import { HaDriver } from "../src/drivers/ha";
import type { Device } from "../src/core/types";

const { HA_URL, HA_TOKEN, HA_ENTITY, HA_SET } = process.env;
if (!HA_URL || !HA_TOKEN) {
  console.error("Set HA_URL and HA_TOKEN (see the header of scripts/ha-smoke.ts)");
  process.exit(2);
}

const ok = (m: string) => console.log(`PASS  ${m}`);
const fail = (m: string): never => {
  console.error(`FAIL  ${m}`);
  process.exit(1);
};

const driver = new HaDriver({ url: HA_URL, token: HA_TOKEN, entityIds: HA_ENTITY ? [HA_ENTITY] : undefined });

try {
  await driver.connect();
  ok("connected + authenticated + subscribed");

  const found = await driver.listEntities();
  ok(`${found.length} climate entit${found.length === 1 ? "y" : "ies"}`);
  for (const f of found) {
    const c = f.caps;
    console.log(
      `      ${f.entityId}  "${f.name}"  ${c.temp.min}-${c.temp.max} step ${c.temp.step}  modes=${c.modes} fans=${c.fans} swings=${c.swings}`,
    );
  }

  if (HA_ENTITY) {
    if (!found.some((f) => f.entityId === HA_ENTITY)) fail(`entity ${HA_ENTITY} not found`);
    const dev: Device = { id: `ha:${HA_ENTITY}`, name: HA_ENTITY, type: "climate", driver: "ha", nativeId: HA_ENTITY };
    await new Promise((r) => setTimeout(r, 500)); // let the initial subscribe_entities snapshot land
    ok(`state ${JSON.stringify({ ...(await driver.getState(dev)), raw: undefined })}`);

    if (HA_SET) {
      const temp = Number(HA_SET);
      if (!Number.isFinite(temp)) fail("HA_SET must be a number");
      const pushed = new Promise<number | undefined>((resolve) => {
        const t = setTimeout(() => resolve(undefined), 8000);
        driver.subscribe((c) => {
          if (c.deviceId === dev.id && c.state.targetTemp === temp) {
            clearTimeout(t);
            resolve(c.state.targetTemp);
          }
        });
      });
      await driver.send(dev, { kind: "climate", targetTemp: temp });
      ok(`set_temperature ${temp} accepted`);
      (await pushed) === temp ? ok("state change pushed back by Home Assistant") : fail("no pushed update within 8s");
    }
  }
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
} finally {
  await driver.disconnect();
}
