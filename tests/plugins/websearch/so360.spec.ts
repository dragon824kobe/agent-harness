import assert from 'node:assert/strict'
import test from 'node:test'
import { parseSo360 } from '../../../src/plugins/websearch/backends/so360.ts'

/** Fixed HTML snapshot of a 360 result page; no live network. */
const SNAPSHOT = `
<li class="res-list" data-result-type="normal" data-result-pos="1"><h3 class="res-title " >
<a href="https://www.so.com/link?m=xxx" data-mdurl="https://www.zhanjiang.gov.cn/notice/2026/bridge" rel="noopener" target="_blank"><em>海湾大桥</em>封闭施工通告</a></h3>
<p class="res-desc"><span class="gray g-c-gray">2026年11月20日&nbsp;-&nbsp;</span><span data-result-summary>第一阶段<em>11月22日</em>至12月7日，南半幅封闭、北半幅双向通行。</span></p>
</li>
<li class="res-list" data-result-type="richsum" data-result-pos="2"><h3 class="res-title"><a href="https://www.so.com/link?m=yyy" data-mdurl="https://www.jiaojing.gov.cn/news/banfu" rel="noopener">湛江交警：海湾大桥半幅封闭</a></h3>
<p class="res-desc"><span data-result-summary>交警部门发布管制通告，半幅封闭施工，保留双向两车道通行。</span></p>
</li>
<li class="res-list" data-result-type="ad" data-result-pos="3"><h3 class="res-title"><a data-mdurl="https://ad.example.com" >广告</a></h3>
<p class="res-desc"><span data-result-summary>广告内容</span></p></li>
`

void test('parseSo360 提取标题/URL/摘要', () => {
  const out = parseSo360(SNAPSHOT)
  assert.equal(out.length, 2, '广告条目应被过滤')
  assert.equal(out[0].title, '海湾大桥封闭施工通告')
  assert.equal(out[0].url, 'https://www.zhanjiang.gov.cn/notice/2026/bridge')
  assert.match(out[0].snippet, /11月22日/)
  assert.equal(out[0].source, 'so360')
  assert.equal(out[1].title, '湛江交警：海湾大桥半幅封闭')
  assert.match(out[1].snippet, /双向两车道/)
})

void test('parseSo360 过滤广告与无 URL 条目', () => {
  const html = `<li class="res-list"><h3><a data-mdurl="https://ok.test">有效</a></h3></li>
    <li class="res-list"><h3><a href="/link?m=x">无data-mdurl</a></h3></li>`
  const out = parseSo360(html)
  assert.equal(out.length, 1)
  assert.equal(out[0].url, 'https://ok.test')
})

void test('parseSo360 空页面返回空数组', () => {
  assert.deepEqual(parseSo360('<html><body>无结果</body></html>'), [])
})

void test('parseSo360 解码实体与 em 标签', () => {
  const html = `<li class="res-list"><h3><a data-mdurl="https://x.test">A&nbsp;&amp;&nbsp;<em>B</em></a></h3>
    <p class="res-desc"><span data-result-summary>one&nbsp;two</span></p></li>`
  const out = parseSo360(html)
  assert.equal(out[0].title, 'A & B')
  assert.equal(out[0].snippet, 'one two')
})
