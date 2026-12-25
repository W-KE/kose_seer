'use strict';
/**
 * 给 NieoCore 里的商品表加上“极速孵化剂”，否则快速孵化的购买提示没有名称和价格。
 * 名称和价格取自服务端 money-products.json；可重复运行，不需要 FFDec。
 * 精灵蛋图片 overlay/resource/egg/ 是官方原文件（https://seer.61.com/resource/egg/），不由脚本生成。
 * 用法: node scripts/build-breeding-client.cjs
 */
const fs = require('node:fs'), path = require('node:path');
const { parseSwf, encodeSwf, longTag } = require('./lib/swf-compile.cjs');
const PRODUCT = 200247, BINARY_DATA = 87, baseline = path.join(__dirname, '../deploy/baseline');

const catalog = JSON.parse(fs.readFileSync(path.join(baseline, 'app/config/data/json/money-products.json'), 'utf8'));
const product = catalog.products.find(entry => entry.productId === PRODUCT);
const line = `\t<item name="${product.name}" productID="${PRODUCT}" itemID="${product.itemIds[0]}" price="${product.coins}" vip="1" gold="0" />\r\n`;
const core = path.join(baseline, 'client/overlay/dll/NieoCore.swf'), source = parseSwf(fs.readFileSync(core));
let found = 0, changed = false;
const tags = source.tags.map(tag => {
    if (tag.code !== BINARY_DATA || !tag.payload.includes('productID="200133"')) return tag.raw;
    found++;
    const xml = tag.payload.subarray(6).toString('utf8');
    const next = xml.replace(new RegExp(`[ \\t]*<item [^>]*productID="${PRODUCT}"[^>]*>\\r?\\n`), '').replace(/<\/root>\s*$/, line + '</root>');
    if (next === xml) return tag.raw;
    changed = true;
    return longTag(BINARY_DATA, Buffer.concat([tag.payload.subarray(0, 6), Buffer.from(next, 'utf8')]));
});
if (found !== 1) throw new Error(`商品表应该只有一份，实际找到 ${found} 份`);
if (changed) fs.writeFileSync(core, encodeSwf(source, tags));
console.log(changed ? 'NieoCore.swf 商品表已更新' : 'NieoCore.swf 已是最新');
