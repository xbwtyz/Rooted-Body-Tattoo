// P01/P02/P05: exact USD minor-unit arithmetic; no provider, taxes, fees or refunds.
import {isMoney,isDepositSetting} from "./contracts.ts";
import type {Money} from "./contracts.ts";
export function roundMinor(numerator:bigint,denominator:bigint):number|null{
 if(numerator<BigInt(0)||denominator<=BigInt(0))return null;
 const q=numerator/denominator,r=numerator%denominator;
 const rounded=q+(r*BigInt(2)>=denominator?BigInt(1):BigInt(0));
 return rounded<=BigInt(Number.MAX_SAFE_INTEGER)?Number(rounded):null;
}
export function depositAmount(price:unknown,setting:unknown):Money|null{
 if(!isMoney(price))return null;
 if(price.minor===0)return {currency:"USD",minor:0};
 if(!isDepositSetting(setting))return null;
 const minor=setting.kind==="amount"?Math.min(price.minor,setting.amount.minor):
  roundMinor(BigInt(price.minor)*BigInt(setting.basisPoints),BigInt(10000));
 return minor===null?null:{currency:"USD",minor};
}
export type Balance=Readonly<{due:Money;overpaid:Money}>;
export function calculateBalance(price:unknown,credited:unknown):Balance|null{
 if(!isMoney(price)||!isMoney(credited))return null;
 return {due:{currency:"USD",minor:Math.max(0,price.minor-credited.minor)},overpaid:{currency:"USD",minor:Math.max(0,credited.minor-price.minor)}};
}
