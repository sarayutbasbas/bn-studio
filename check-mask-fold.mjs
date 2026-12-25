import assert from "node:assert/strict";
export async function checkMaskFold(p, people=false) {
  const root=p.locator(people?".peopleDialog":"main[data-mask-brush]");
  const bar=root.locator(".brushHeader");
  const fold=bar.getByRole("button",{name:"หุบเมนูมาสก์"});
  await fold.waitFor();
  if(await bar.locator(".lucide-eye,.lucide-eye-off").count())
    assert.equal(await fold.evaluate(el=>el.previousElementSibling.getAttribute("aria-label")),"แสดงมาสก์");
  await fold.tap();
  await p.waitForTimeout(330);
  const size=await bar.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return [r.bottom,innerHeight,r.height,el.scrollWidth,el.clientWidth];
  });
  console.log("Folded",size);
  assert.ok(Math.abs(size[0]-size[1])<2 && size[3]<=size[4]+1);
  if(!people)assert.equal(await root.locator("nav:visible,.tabs:visible,.maskTabs:visible,.maskFooter:visible").count(),0);
  await bar.getByRole("button",{name:"กางเมนูมาสก์"}).tap();
  await p.waitForTimeout(320);
  assert.ok(await fold.isVisible());
}
