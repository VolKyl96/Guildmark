import { formatClockHHMM, resolveMsg, t } from "@guildmark/core";
import { Rubric } from "../../kit/Buttons";
import { SeasonWheel } from "../../kit/SeasonWheel";
import { useSelector } from "../../store/store";
import { MarketTable } from "./MarketTable";
import { SeasonOrders } from "./SeasonOrders";

export function SeasonsTab() {
  const locale = useSelector((s) => s.locale);
  const view = useSelector((s) => s.worldView);
  const sales = [...view.recentSales].reverse();

  return (
    <>
    <div class="gm-seasons">
      <SeasonWheel minute={view.minute} locale={locale} size={220} legend />
      <div>
        <Rubric>{t("book.sales", locale)}</Rubric>
        {sales.length === 0 ? (
          <p class="gm-note">{t("book.no_sales", locale)}</p>
        ) : (
          <ul class="gm-sales">
            {sales.map((sale) => {
              const shop = view.workshops.find((w) => w.id === sale.workshopId);
              return (
                <li key={sale.id} class="gm-num">
                  {t("book.sale_line", locale, {
                    time: formatClockHHMM(sale.minute),
                    shop: shop ? resolveMsg(shop.name, locale) : "—",
                    gold: sale.goldPaid,
                  })}
                  <span class="gm-aux"> · {t(`stratum.${sale.stratum}`, locale)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
    <MarketTable />
    <SeasonOrders />
    </>
  );
}
