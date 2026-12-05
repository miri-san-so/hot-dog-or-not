"use client";

import { useSyncExternalStore } from "react";
import { BrandLogo } from "@/components/organisms/branding/brand-logo";
import { getBrand, getServerBrand, subscribeToBrand } from "@/lib/brand-store";

/**
 * Header brand: logo and product name.
 * Renders the deployer defaults on the server, then any branding saved in this browser.
 * The logo box has a fixed size and the name stays on one line, so swapping them does not shift the layout.
 *
 * @returns The logo and name.
 */
export function BrandMark() {
  const brand = useSyncExternalStore(subscribeToBrand, getBrand, getServerBrand);

  return (
    <div className="topbar__brand">
      <span className="topbar__mark">
        <BrandLogo src={brand?.logoSrc ?? null} className="topbar__logo" />
      </span>
      <span className="topbar__name">{brand?.productName}</span>
    </div>
  );
}
