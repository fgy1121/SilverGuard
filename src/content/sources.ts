export interface OfficialSource {
  id: string;
  organization: string;
  title: string;
  url: string;
  publishedAt: string;
  verifiedAt: string;
  supports: string[];
  replacementFor?: string;
}

export const SOURCES: OfficialSource[] = [
  {
    id: 'R1', organization: '中共绵阳市委政法委／绵阳长安网（报道绵阳市公安局涪城区分局）',
    title: '冒充客服诱导屏幕共享的防范提示',
    url: 'https://www.mianyangpeace.gov.cn/fxyj/20260820/3067760.html', publishedAt: '2026-08-20', verifiedAt: '2026-11-27',
    supports: ['protectSecrets', 'rejectRemoteAccess'], replacementFor: '原平川公安链接抓取失败，以同主题官方报道替换；展示标题省略具体品牌与金额。',
  },
  {
    id: 'R2', organization: '民政部、原中国银行保险监督管理委员会、国家市场监督管理总局',
    title: '关于以养老服务名义非法集资、欺诈销售“保健品”的风险提示',
    url: 'https://www.mca.gov.cn/n152/n165/c39256/content.html', publishedAt: '2019-12-03', verifiedAt: '2026-11-27',
    supports: ['pausePayment', 'verifyClaims'], replacementFor: '原国务院客户端链接抓取失败，以三部门官网原文替换。',
  },
  {
    id: 'R3', organization: '南京市公安局', title: '南京反诈专用号码96110正式上线',
    url: 'https://gaj.nanjing.gov.cn/njsgaj/202103/t20210331_2865220.html', publishedAt: '2021-03-31', verifiedAt: '2026-11-27',
    supports: ['protectSecrets', 'avoidUnknownLinks', 'seekHelp'],
  },
  {
    id: 'R4', organization: '攀枝花市公安局', title: '我被诈骗了，现在该怎么办？',
    url: 'http://gaj.panzhihua.gov.cn/hdjl/zmhdcjwtzsk/rdwd/10216766.shtml', publishedAt: '2025-05-29', verifiedAt: '2026-11-27',
    supports: ['pausePayment', 'seekHelp'],
  },
  {
    id: 'R5', organization: '国家市场监督管理总局、中国消费者协会',
    title: '联合发布防范“保健品”诈骗消费提示',
    url: 'https://www.samr.gov.cn:8007/xw/sj/art/2025/art_a5fe6982180c4219b263bbba42bfd77b.html', publishedAt: '2025-04-30', verifiedAt: '2026-11-27',
    supports: ['verifyClaims', 'seekHelp'], replacementFor: '原 SAMR 链接抓取失败，以同页面官方备用地址替换。',
  },
  {
    id: 'R6', organization: '武汉市公安局（转载中国警察网）', title: '反诈利器再添新成员',
    url: 'https://gaj.wuhan.gov.cn/jmzx/jfts/202506/t20250626_2601161.html', publishedAt: '2025-06-26', verifiedAt: '2026-11-27',
    supports: ['verifyIdentity', 'avoidUnknownLinks', 'seekHelp'],
  },
  {
    id: 'R7', organization: '深圳市公安局／深圳政府在线知识库',
    title: '你知道什么是反诈预警劝阻吗？',
    url: 'https://www.sz.gov.cn/hdjl/ywzsk/gaj/xz/content/post_13026459.html', publishedAt: '2026-10-16', verifiedAt: '2026-11-27',
    supports: ['rejectRemoteAccess', 'pausePayment', 'seekHelp'],
  },
  {
    id: 'R8', organization: '工业和信息化部办公厅',
    title: '关于进一步抓好互联网应用适老化及无障碍改造专项行动实施工作的通知',
    url: 'https://www.miit.gov.cn/jgsj/xgj/wjfb/art/2021/art_81e8b738d6b24ad6a04f7ecb3f4e0702.html', publishedAt: '2021-04-12', verifiedAt: '2026-11-27',
    supports: ['大字', '高对比', '键盘', '语音阅读'],
  },
  {
    id: 'R9', organization: 'W3C', title: 'Web Content Accessibility Guidelines (WCAG) 2.2',
    url: 'https://www.w3.org/TR/WCAG22/', publishedAt: '2024-12-12', verifiedAt: '2026-11-27',
    supports: ['对比度', '焦点可见', '重排', '目标尺寸'],
  },
  {
    id: 'R10', organization: '大连市公安局', title: '给骗子转账后成功追回，因为做对了这件事……',
    url: 'https://ga.dl.gov.cn/art/2025/5/6/art_4086_2438265.html', publishedAt: '2025-05-06', verifiedAt: '2026-11-27',
    supports: ['pausePayment', 'seekHelp'],
  },
  {
    id: 'R11', organization: '青岛市公安局／青岛政务网', title: '夏季攻势｜赶在骗子得逞之前（一）',
    url: 'http://www.qingdao.gov.cn/ywdt/bmdt/202606/t20260602_10624015.shtml', publishedAt: '2026-06-02', verifiedAt: '2026-11-27',
    supports: ['追回难度极大，不能承诺追回'],
  },
];
