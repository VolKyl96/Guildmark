import { MarriageCharterModal } from "./MarriageCharterModal";
import { TapestryTree } from "./TapestryTree";
import { TraditionTree } from "./TraditionTree";

/** The Family Tapestry spread: kin, charters and the Tradition Tree. */
export function LineageTab() {
  return (
    <>
      <TapestryTree />
      <MarriageCharterModal />
      <TraditionTree />
    </>
  );
}
