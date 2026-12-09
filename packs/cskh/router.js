// Định tuyến 4 nấc CSKH, phân tích thông số hàng/cước/RFQ và tra bảng cước chuẩn (Điều VI).
import { normVi } from '../../core/text.js';
import { cheSdt, DEFAULT_COMPANY_PHONES } from '../../core/sdt.js';
import { extractPhone } from '../../core/customers.js';
import { BIEU_CUOC, HOTLINE, TU_KHOA_NGANH } from './data.js';

export const BRANDS = 'gucci|louis vuitton|lv|chanel|dior|nike|adidas|apple|iphone|hermes|prada|rolex|burberry|balenciaga|samsung|sony|ysl|lacoste|cartier|versace|fendi|coach|michael kors|zara|uniqlo|supreme|puma|converse|vans|crocs|jordan|omega|new balance|onitsuka|chrome hearts|miu miu|celine|loewe|bottega|goyard|givenchy|valentino|moncler|arcteryx|stussy|mlb|gentle monster|ray[\\s-]?ban|pandora|swarovski|tiffany|tag heuer|tissot|hublot|patek|asics|fila|mizuno|reebok|skechers|levis|calvin klein|tommy|mcm|vinfast|honda|yamaha|toyota|hyundai|mazda|mercedes|bmw|audi|porsche|lexus|tesla|byd|suzuki|vespa|piaggio|xiaomi|huawei|oppo|dyson|lego|3m';
const SHTT_RATIO = String.raw`1\s*[:\/-]\s*1(?![\/-]\d)`;
export const SHTT_ITEMS = String.raw`tui(?:\s+xach)?|vi|balo|that lung|kinh(?:\s+(?:mat|ram|can|thoi\s+trang))?|mat\s+kinh|giay(?:\s+(?:dep|the\s+thao|da))?|sneaker|boot|ao(?:\s+(?:khoac|thun|so\s+mi))?|quan(?:\s+ao)?|dong ho|dep|mu|non|phu kien|trang suc|nuoc hoa|my pham|loa|tai nghe(?:\s+[a-z0-9]+){0,2}|vali|va\s*li|son|vay|dam|sac\s+du\s+phong|pin\s+du\s+phong|dien\s+thoai|may\s+say(?:\s+toc)?|do\s+choi|bo(?:\s+[a-z0-9]+)?`;
const RE_PROHIBITED = /\b(vu khi|sung dan|sung hoi|chat no|thuoc no|phao hoa|phao no|ma tuy|chat cam|nga voi|te giac|dong vat quy hiem|hang quoc cam)\b/;
const RE_VI_COUNTERFEIT = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:hàng|đồ|túi(?:\s+xách)?|ví|balo|ba\s+lô|thắt\s+lưng|kính(?:\s+(?:mắt|râm|cận|thời\s+trang))?|mắt\s+kính|giày(?:\s+(?:dép|thể\s+thao|da))?|sneaker|boot|áo(?:\s+(?:khoác|thun|sơ\s+mi))?|quần(?:\s+áo)?|đồng\s+hồ|dép|mũ|nón|phụ\s+kiện|trang\s+sức|nước\s+hoa|mỹ\s+phẩm|loa|tai\s+nghe(?:\s+[\p{L}\p{N}]+){0,2}|vali|va\s*li|son|váy|đầm|sạc\s+dự\s+phòng|pin\s+dự\s+phòng|điện\s+thoại|máy\s+sấy(?:\s+tóc)?|đồ\s+chơi|bộ(?:\s+[\p{L}\p{N}]+)?|${BRANDS})(?:\s+(?!giá\b|gia\b|nhái\b|nhai\b|không\s+(?:giả|nhái)|mua\b|bán\b|nhập\b|làm\b)[\p{L}\p{N}-]+){0,3}\s+(?:giả|nhái)(?![\p{L}\p{N}])(?!\s+(?:da|mây|tre|gỗ|đá|đồng|kim|ngọc|sứ|gạch|cổ|lông|váy|vest|cói|nhung|nỉ)(?![\p{L}\p{N}]))`, 'u');
const RE_SHTT_PREVENTION = /\b(?:phan biet|tranh mua|cach loc)\b/;
const RE_SHTT_ORDER = /\b(?:gia cong|lam hang|tim xuong|tim nguon|dat xuong|san xuat|dat hang|dat lam|xuong may|dat may|nhap\s*(?:si|lo)|ban\s*si|lay\s*si|dat\s*si|gia\s*si|nguon\s*si|buon\s*si|mua\s*si(?!\s*(?:o\s+dau|o\s+san|san\s+nao|trang\s+nao))|may\s+(?:ao|quan|tui|balo|vay|dam|do|mac|mu|non|giay|dep))\b/;
const RE_NO_AUTH = /\b(?:chua|khong)\s+(?:co\s+|duoc\s+|xin\s+)?(?:giay(?:\s+to)?\s+)?uy quyen\b/;
const RE_FAMOUS_OR_3P = new RegExp(String.raw`\b(?:${BRANDS}|noi tieng|hang hieu|thuong hieu lon|ben thu (?:ba|3))\b`);
const RE_SHTT_COUNTERFEIT = (() => {
  const noCh = String.raw`(?![^\n]*(?<!\b(?:khong|chua|phi|gia|nhai|giong|nhu|tuong tu|gia lam(?:\s+hang)?|lam gia(?:\s+hang)?)\s+)\bchinh hang\b)`;
  return new RegExp([
    String.raw`\b(?:(?:super[\s-]*)?fake(?:\s*(?:${SHTT_RATIO}|[12]))?|like[\s-]*auth|replica(?:\s*${SHTT_RATIO})?|rep\s*${SHTT_RATIO}|(?:hang|do|loai)(?:\s+(?!gia\b|_gia_tien_\b|nhai\b|khong\s+(?:gia|nhai)|mua\b|ban\b|nhap\b|lam\b)[a-z0-9-]+){0,3}\s+(?:gia\s+nhai|nhai|rep|sieu\s+cap|${SHTT_RATIO})|(?:${SHTT_ITEMS}|${BRANDS})(?:\s+(?!gia\b|_gia_tien_\b|nhai\b|khong\s+(?:gia|nhai)|mua\b|ban\b|nhap\b|lam\b)[a-z0-9-]+){0,3}\s+(?:gia\s+nhai|nhai|rep|sieu\s+cap|${SHTT_RATIO})|(?:${SHTT_ITEMS})(?:\s+(?!gia\b|_gia_tien_\b|nhai\b|khong\s+(?:gia|nhai)|mua\b|ban\b|nhap\b|lam\b)[a-z0-9-]+){0,3}\s+gia\s+(?:${BRANDS}))\b|\b(?:hang|do|${SHTT_ITEMS}|${BRANDS})(?:\s+(?!gia\b|_gia_tien_\b|nhai\b|khong\s+(?:gia|nhai)|mua\b|ban\b|nhap\b|lam\b)[a-z0-9-]+){0,3}\s+gia\b(?!\s*(?:(?![^\n]{0,45}\b(?:${BRANDS}|nhai|fake|rep|replica|sieu\s+cap)\b)(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|(?:duoi|tu|khoang|tam|hon|tren|toi|den|gan|chua|bang)\s+(?:\d+(?:[.,]\d+)?(?:\s*(?:k|tr|trieu|ty|ti|d|dong|vnd|usd|rmb|cny|ndt))?|mot|hai|ba|bon|nam|sau|bay|tam|chin|muoi|tram|nghin|ngan|trieu|ty|ti))\b|(?:dung|cong|dinh|cam|suc|vi|nhiet|co|toc|re|tot|cao|thap|si|le|goc|xuong|tri|thanh|ca|bao|mem|hop|uu|da|long|go|ban|mua|nhap|von|niem|may|tre|dong|kim|ngoc|su|gach|vay|vest|coi|nhung|ni|dat|mac|sao|nhieu|hoi|the|chat|nhi|a|em|shop)\b))`,
    String.raw`\b(?:(?:ty|ti)\s*le\s*${SHTT_RATIO}|(?:hang|do|loai|ban|giay|tui|ao|kinh|dong\s*ho|vi|balo|dep)\s+f1|(?:auth|hang)\s+tuon|tuon\s+xuong)\b`,
    String.raw`\b(?:${SHTT_ITEMS}|${BRANDS}|hang|do|loai|chuan|chat|mau|xuong)\b[^\n]{0,20}\bsieu\s+cap\b`,
    String.raw`\b(?:gia mao nhan hieu|hang gia mao|gia\s+nhai|nhai (?:thuong hieu|nhan hieu|logo)|(?:gia (?:lam|dang)|giong) (?:hang )?chinh hang)\b|\blogo\s+(?:(?:thuong hieu|nhan hieu)\s+)?noi tieng\b|\b(?:khong|chua|phi)\s+chinh\s+hang\b`,
    String.raw`\b(?:gan|in|dinh|theu|khac|co)\s+(?:nhan hieu|thuong hieu|logo)\b${noCh}[^\n]{0,30}\b(?:${BRANDS}|noi tieng)\b|\b(?:gan|(?<!\b(?:mayx|may|muc|giay|dau|ban|made)\s+)in|dinh|theu|khac)\b${noCh}[^\n]{0,30}\b(?:${BRANDS})\b`,
  ].join('|'));
})();
const RE_BRAND = new RegExp(String.raw`\b(?:${BRANDS})\b`);
const RE_NO_LOGO = /\b(?:(?:khong|chua)(?:\s+(?:co|in|theu|gan|dap|ep|dan|khac|dinh))?\s+(?:logo|(?:nhan|thuong)\s+hieu)|bo\s+logo)\b/g;
const RE_LEN_3M = /\b(?:(?:chieu|be|do)\s+(?:dai|rong|cao|ngang|sau|day)|dai|rong|cao|ngang|sau|day|kho|kich\s+thuoc|cach|cuon\s+dai|(?:tam|vai|bat|luoi|tham|thang|thanh|cap|day|rem|ong|den|ban|ghe|tu|ke|cua|vach|khung|cot(?:\s+den)?|bien(?:\s+hieu)?|chu(?:\s+noi)?|bang(?:\s+hieu)?|tru)(?:\s+(?!(?:3m|hang|hieu|chinh|gia|nhai|logo|nhan|thuong|bao|an|phong|chong\s+(?:bui|doc|on|hoa\s+chat|tia)|khau|mat|loc|nham|keo|dinh|dinh_keo)\b)[a-z0-9_-]+){0,4})\s+3m\b|\b\d+(?:[.,]\d+)?\s*m?\s*[x*]\s*3m\b|\b3m\s*[x*]\s*\d+/g;
const RE_BRAND_NO_CH = new RegExp(String.raw`\b(?:${BRANDS})\b(?![^\n]*(?<!\b(?:khong|chua|phi|gia|nhai|giong|nhu|tuong tu|gia lam(?:\s+hang)?|lam gia(?:\s+hang)?)\s+)\bchinh hang\b)`);
const RE_OWN_LOGO = /\b(?:dong phuc(?:\s+(?:cong nhan|nhan vien|hoc sinh|sinh vien|cong so|nha hang|khach san|bao ho|the thao|lop|truong|cong ty|quan|shop))?|(?:ao(?:\s+(?:khoac|thun|bao ho|so mi|gio|polo))?|quan(?:\s+ao)?|mu|non|do(?:\s+bao ho)?|trang phuc)\s+(?:cong nhan|nhan vien|hoc sinh|sinh vien|cong so|bao ho|nha hang|khach san|xuong|cong ty|doanh nghiep|doi nhom)|truong(?:\s+hoc)?|lop|clb|cau lac bo|cong ty|doanh nghiep|noi bo|shop|quan|su kien|quang cao|qua tang)(?:\s+(?:in|theu|dap|ep|gan|co|hoc))?\s+logo\b|\blogo\b[^\n]{0,35}\b(?:rieng|tu\s+(?:thiet ke|lam|tao)|cua\s+(?:thuong hieu\s+)?(?:minh|em|anh|chi|shop|cong ty|toi|ben|chung|quan)|ben\s+(?:em|minh|anh|chi|toi)|cong ty|doanh nghiep|shop\s+(?:em|minh|toi)|dong phuc|noi bo|theo\s+(?:yeu cau|mau)|thuong hieu\s+(?:viet(?:\s+nam)?|rieng|moi|noi dia|cua|ben|nha|ca nhan|minh|em|toi|shop|cong ty)|tieng\s+(?:viet|anh|trung|nhat|han)|truong(?:\s+hoc)?|lop|clb|noi\s+bat|don\s+gian|nho\s+gon|sang\s+trong|quang\s+cao|qua\s+tang|su\s+kien|cho\s+xuong|don\s+vi|doi\s+nhom|team|tre(?:\s+trung)?|nang\s+dong|ca\s+tinh|thanh\s+lich|hien\s+dai|doc\s+dao|sang\s+tao|de\s+thuong|cute|art|chill|street|sport|classic|phong(?:\s+cach)?|toi\s+gian)\b/;
const RE_OEM_LOGO = /\b(?:oem|gia cong|xuong(?:\s+(?:may|lam|san xuat))?|tim xuong|dat lam|san xuat)\b[^\n]{0,40}\blogo\s+(?:(?:thuong hieu|nhan hieu)\s+)?(?!(?:rieng|moi|chinh hang|cua|ben|cong ty|doanh nghiep|shop|tu|theo|dong phuc|noi bo|noi\s+dia|nhan\s+dien|dac\s+trung|du\s+an|dong\s+bo|chuyen\s+dung|thuong\s+hieu|nhan\s+hieu|khach(?:\s+san)?|benh\s+vien|quan|nha hang|ca nhan|minh|em|anh|chi|toi|ban|bao\s+ho|nhan\s+vien|sinh\s+vien|cong\s+so|the\s+thao|theu|in|dap|ep|3d|cao su|silicon|kim loai|nhiet|chuyen\s+nhiet|phan\s+quang|da\s+quang|nhu|uv|dtf|lua|luoi|offset|laser|det|dan|pet|pu|pvc|tpu|chim|bong|mo|cuom|kim\s+tuyen|son|muc|vai|nhua|decal|chu|hinh|ten|mau|dep|sac|ro|nho|to|lon|tron|vuong|vang|trang|den|xanh|bac|do|hong|tim|cam|nau|xam|ghi|be|kem|reu|mini|ngang|doc|noi|khong|len|vao|tren|o|giup|ho|a|nhe|nha|duoc|viet|tieng|truong|lop|clb|cau\s+lac\s+bo|noi\s+bat|don\s+gian|sang\s+trong|quang\s+cao|qua\s+tang|su\s+kien|cho|de|va|hay|hoac|voi|cung|kem|gom|loai|kieu|size|gia|_gia_tien_|cafe|ca\s+phe|coffee|tra\s+sua|spa|salon|nail|gym|yoga|resort|homestay|studio|bakery|tiem|nha\s+khoa|phong\s+kham|ky\s+niem|sinh\s+nhat|hoi\s+(?:thao|nghi)|khai\s+truong|teambuilding|team\s+building|tri\s+an|thanh\s+lap|chuong\s+trinh|giai\s+dau|xuong|cong|nhan|hoc|san|xuat|mat|nguc|lung|tay|co|vai|suon|tui|than|duoi|dau|giua|trai|phai|truoc|sau|don|nhom|team|doi|full|custom|tinh(?:\s+te)?|basic|vintage|retro|minimal|chuan|xinh|net|xin|vip|cool|tre(?:\s+trung)?|nang\s+dong|ca\s+tinh|thanh\s+lich|hien\s+dai|doc\s+dao|sang\s+tao|de\s+thuong|cute|art|chill|street|sport|classic|phong(?:\s+cach)?|toi\s+gian|0\d{8})\b)[a-z][a-z0-9]{1,}/;
const ACC_ADJ = String.raw`nhanh|khong\s+day|tu\s+tinh|magsafe|type[\s-]*c|usb[\s-]*c|lightning|pd|\d+w|trong(?:\s+suot)?|silicon|nhua|da|chong\s+soc|gia\s+re|ben`;
const ACC_DEV = String.raw`(?:apple|iphone|samsung)(?:\s+(?:pro|max|plus|ultra|mini|air|fe|fold|flip|note|se|[a-z]?\d{1,2}[a-z]?)){0,4}`;
const ACC_BRAND_RE = new RegExp(String.raw`\b(op lung|bao da|(?:kinh\s+)?cuong luc|mieng dan(?:\s+man hinh)?|cap sac|day sac|cu sac|day deo|op dien thoai|gia do)(?:\s+(?:${ACC_ADJ})){0,4}(?:\s+(?:cho|danh cho|tuong thich|dung cho))?(?:\s+(?:may|dien thoai|dong|dong ho))?\s+${ACC_DEV}(?:\s*(?:,|va|hoac|hay)\s*(?:(?:cho|danh cho|tuong thich|dung cho)\s+)?${ACC_DEV}){0,3}\b`, 'g');
const TE_RMB = String.raw`(?<!\b(?:quoc|thuc|kinh|y|tinh|hau|co|sinh|tri|chi|cao|dat|mac|cham|kem|xau|toi|qua|rat|cuc|kha|hoi|khong|sao|buon|chan|le|nghe|tai|nguyen|phuc|tap|vu|my|the|giao|dich\s+vu|chat\s+luong|thai\s+do|giao\s+hang|mang|app)\s+)\bte\b(?!\s+(?:(?:hom\s+nay\s+)?(?:(?:sao|qua)\s+(?:vay|the(?!\s+nao)|a|nhi|nhe|nha)|(?:vay|the(?!\s+nao)|sao)(?:\s+(?:a|nhi|nhe|nha|shop|em|ad|anh|chi|oz|ban)){0,2}(?=[?!.\s]*$)|(?:hoi|rat|kha|cuc|qua)?\s*(?:cao|dat|mac|chat))|vay|the(?!\s+nao)|qua(?!\s+ngan\s+hang)|lam|that|hai|bac|nhat|hon|di|nhi|luon|roi|chet|ghe)\b)`;
const FX_VERB = String.raw`(?:quy doi|t[iy]\s*gia|doi\s+(?:tien|ngoai\s+te|rmb|cny|ndt|${TE_RMB}))`, BANK_NEG_W = String.raw`(?:khong(?:\s+(?:muon|dung))?|chang|cha|dung(?:\s+co)?|chua|tranh|ne|khoi|mien)`, BANK_NEG_R = String.raw`${BANK_NEG_W}\s+(?:(?:can|thong|he|phai|di|chuyen|tien)\s+){0,3}(?:(?:qua(?:\s+(?:tai\s+khoan|chuyen\s+khoan))?|chuyen\s+khoan(?:\s+qua)?(?:\s+tai\s+khoan)?)\s+)?(?:ngan\s+hang|bank)`;
const RE_LEGAL_CUSTOMS_QUERY = new RegExp([
  String.raw`\b(?:tach\s*(?:ma|lo|rieng)|gop\s*(?:ma|chung)|ap\s*ma|nhom\s+\d{4}|chu\s*giai\s*(?:phan|chuong|\d))\b`,
  String.raw`\btach\b[\s\S]{0,30}\b(?:ma|hs|nhom|\d{4})\b|\bgop\b[\s\S]{0,30}\b(?:ma|hs|nhom|\d{4})\b`,
  String.raw`\b\d{4}(?:\.\d{2}){0,2}\s*vs\b|\bvs\s*\d{4}|\b(?:ma\s*hs|pin|lo\s*nuong|noi\s*chien|tien\s*kiem|hau\s*kiem)\b[\s\S]{0,30}\bvs\b`,
  String.raw`\b(?:ktcl|ktcn|tien kiem|hau kiem|qcvn|hop quy|kiem tra chuyen nganh|36\/2026|37\/2026)\b`,
  String.raw`\bkiem tra chat luong\b[\s\S]{0,25}\b(?:nhap khau|hai quan|thong quan|nha nuoc|rui ro|nghi dinh|thong tu|37\/2026|36\/2026|qcvn|hop quy)\b`,
  String.raw`\b(?:nhan\s*(?:nl|nang luong)|dan nhan nang luong|04\/2017|1725\/qd|khai bao hoa chat|26\/2026|chuong\s*(?:28|29))\b`,
  String.raw`\b(?:class\s*9|un\s*3480|un\s*3481|un\s*38\.?3|msds|34\/2024|giay to.*hang nguy hiem|hang nguy hiem.*(?:giay to|thu tuc|khai bao|van chuyen))\b`,
  String.raw`\b(?:rui ro.*hai quan|hai quan.*rui ro|xu phat|bi phat|muc phat|nghi dinh|theo nd|nd nao|luat shtt|so huu tri tue|99\/2013|186\/2026|128\/2020|169\/2026|06\/2026|tam dung thong quan)\b`,
  String.raw`\b(?:khai sai|vnaccs|xuat xu)\b|\bgia cong\b[^\n]{0,60}\b(?:giay phep|thue|mien thue|ktcl|thu tuc)\b|\bmien thue\b[^\n]{0,60}\b(?:giay phep|ktcl|thu tuc)\b|\b(?:c\/o\s+(?:mau|form)\s+[a-z0-9-]+|co\s+(?:mau|form)\s+(?:[a-z]|ak|aj|ai|vk|cptpp|eur|rcep)|form\s+e)\b`,
  String.raw`(?:\b(?:gtgt|giam\s*(?:thue\s*)?vat|31\/12\/2026|04\/01\/2027|174\/2025|204\/2025|181\/2025|353\/nq|66\/2025|ttdb|tieu thu dac biet|btu)\b|\bvat\s*(?:8|10)%(?![a-z0-9])|(?:8|10)%\s*vat\b)`,
  String.raw`(?:mo\b[\s\S]{0,16}|dang ky\b[\s\S]{0,25})\b(?:2027|qua ngay|31\/12\/2026|vat)\b`,
  String.raw`\b(?:tri gia tinh thue|tri gia hai quan|local\s*charges?|cuoc am|cic|thc|cfs|d\/o|39\/2015|167\/2025|tham van gia|(?:2|hai)\s*bo\s*(?:invoice|hoa\s+don|chung\s+tu)|under[\s-]*invoice|khai\s+thap)\b`,
  String.raw`\b(?:phu phi|lcl)\b[\s\S]{0,40}\b(?:tri gia|tinh thue|cong vao)\b`,
  String.raw`\b${FX_VERB}\b[^\n]{0,40}(?:\b(?:vnd|rmb|cny|ndt|usd|tu do|cho den|ngoai te|ngoai ngan hang)\b|${TE_RMB})|\b(?:doi|chuyen(?:\s+(?:coc|tien|khoan))?)\b[^\n]{0,25}\b(?:sang|ra|ve)\s+(?:rmb|cny|ndt|ngoai\s+te|nhan\s+dan\s+te|${TE_RMB})\b|\b${FX_VERB}\b[^\n]{0,30}\b(?:tu do|cho den)\b|\bvnd\b[^\n]{0,30}(?:\b(?:rmb|cny|ndt)\b|${TE_RMB})|(?:\b(?:rmb|cny|ndt)\b|${TE_RMB})\s+(?:sang|ra|ve)\s+vnd\b|\b${BANK_NEG_R}\b|\b(?:thanh toan|chuyen tien)\b(?:(?![^\n]{0,25}\b(?:quoc te|thuong mai)\b)(?![^\n]{0,50}\b(?<!${BANK_NEG_W}(?:\s+(?:can|thong|he|phai|di|chuyen|tien|qua)){0,3}\s+)(?:qua\s+(?:(?:tai|chuyen)\s+khoan\s+)?(?:ngan\s+hang|bank)|(?:bang\s+)?chuyen\s+khoan(?:\s+qua)?\s+(?:ngan\s+hang|bank))\b)(?![^\n]{0,50}\bchinh\s+ngach\b)[^\n]{0,30}\btu do\b|[^\n]{0,45}\b(?:cho\s+den|ngoai\s+ngan\s+hang|${BANK_NEG_R})\b|[^\n]{0,35}\btu do\b[^\n]{0,35}(?:\b(?:cho\s+den|ngoai\s+ngan\s+hang|${BANK_NEG_R}|rmb|cny|ndt)\b|${TE_RMB}))`,
  String.raw`(?<!\b(?:danh|bao)\s+)\bgia\s+(?:\d+(?:[.,]\d+)?\s+)?(?:rmb|cny|ndt|nhan\s+dan\s+te|${TE_RMB})\b[^\n]{0,40}\b(?:cho\s+den|tu\s+do|ngoai\s+(?:ngan\s+hang|luong)|hom\s+nay(?!\s+(?:(?:sao|qua)\s+(?:vay|the(?!\s+nao)|a|nhi|nhe|nha)|(?:vay|the(?!\s+nao)|sao)(?:\s+(?:a|nhi|nhe|nha|shop|em|ad|anh|chi|oz|ban)){0,2}(?=[?!.\s]*$)|(?:hoi|rat|kha|cuc|qua)?\s*(?:cao|dat|mac|chat))\b)|bao\s+nhieu|tinh\s+sao)\b|(?<!\bdanh\s+)\bgia\s+\d+(?:[.,]\d+)?\s*(?:rmb|cny|ndt|nhan\s+dan\s+te|${TE_RMB})\b|\b(?:mua|ban|nap|chuyen(?:\s+(?:khoan|tien|ho|thang))?|thanh\s+toan)\s+(?:\d+(?:[.,]\d+)?\s+)?(?:rmb|cny|ndt|nhan\s+dan\s+te|${TE_RMB})\b[^\n]{0,40}\b(?:truc\s+tiep|xuong|1688|taobao|alipay|wechat|cho\s+den|tu\s+do|ngoai\s+(?:ngan\s+hang|luong)|hom\s+nay(?!\s+(?:(?:sao|qua)\s+(?:vay|the(?!\s+nao)|a|nhi|nhe|nha)|(?:vay|the(?!\s+nao)|sao)(?:\s+(?:a|nhi|nhe|nha|shop|em|ad|anh|chi|oz|ban)){0,2}(?=[?!.\s]*$)|(?:hoi|rat|kha|cuc|qua)?\s*(?:cao|dat|mac|chat))\b)|bao\s+nhieu|tinh\s+sao|trung\s+quoc)\b|\b(?:${TE_RMB}|rmb|cny|ndt|nhan\s+dan\s+te|ngoai\s+te)\b[^\n]{0,25}\b(?:cho\s+den|tu\s+do|ngoai\s+ngan\s+hang)\b|\b\d+(?:[.,]\d+)?\s*(?:rmb|cny|ndt|nhan\s+dan\s+te|${TE_RMB})\s+(?:(?:gia|doi|quy\s+doi|duoc|ra|sang|la)\s+){0,3}(?:bao\s+nhieu|tinh\s+sao)\b`,
  String.raw`\b(?:113\/2017|28\/2026|tien\s+chat|butanediol|bdo|54\/2014|phi\s+mau\s+dich|gacc|(?<!op\s+lung\s+|bao\s+da\s+|gia\s+do\s+)tu\s+tinh|nam\s+cham|magnetic|sac\s+du\s+phong[^\n]{0,160}(?:20gp|40hc|cont|nguy\s+hiem)|(?:20gp|40hc|cont|nguy\s+hiem)[^\n]{0,160}sac\s+du\s+phong|(?:8507\.?60|pin\s+(?:lithium|nguy\s+hiem))[^\n]{0,160}(?:20gp|40hc|vo\s+cont|cont\s+kho)|phu\s+phi\s+dg|0\s*usd\s*\/\s*cbm|am\s+\d+\s*usd|1\s*cbm\s*=\s*167|revenue\s*ton|(?:rong|dai|cao)\s*2(?:3[5-9]|[4-9]\d)\s*cm[^\n]{0,80}(?:40hc|cont)|flat\s*rack|open\s*top|mooc\s*lun|qua\s+kho(?!\s+(?:oz|bang\s+tuong|dong\s+hung|quang\s+chau|ha\s+noi|hcm|sai\s+gon|ngoai\s+quan)\b))\b`,
].join('|'));
const RE_SHTT_RISK = /\b(?:rui ro|xu phat|bi phat|muc phat|nghi dinh|theo nd|nd nao|luat shtt|so huu tri tue|vi pham|co sao|hai quan)\b/;

export function classifySpecialXnk(t, rawText = '') {
  const norm = normVi(t || rawText);
  const rawOrig = String(rawText || t || ''), rawLower = rawOrig.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  const baseLegal = normVi(rawLower.replace(/\bcho\s+đến\b/giu, 'cho_toi')).replace(/\[ngu canh:[^\]]*\]/g, ' ').replace(/\b(?:ko|k(?=\s+(?:qua|can|thong|he|phai|di|chuyen|co|dung|lam|muon)\b))\b/g, 'khong').trim();
  const isPureFreight = RE_TIER1_FREIGHT.test(baseLegal) && /\b(?:cuoc|van chuyen|gia ship)\b/.test(baseLegal)
    && !/\b(?:thue|uu dai|c\/o|co (?:mau|form)|form e|quy tac|giay phep|ktcl|phat|nghi dinh|khai sai|hai quan|tri gia|vnaccs|tu tinh|nam cham|magnetic|phu phi dg|msds|un\s*38\.?3|un\s*3480|un\s*3481|pin\s+nguy\s+hiem|8507\.?60|revenue ton|flat rack|open top|mooc lun|20gp|40hc)\b/.test(baseLegal);
  const legalNorm = isPureFreight ? baseLegal.replace(/\bxuat xu\b/g, ' ') : baseLegal;
  const isLegal = RE_LEGAL_CUSTOMS_QUERY.test(legalNorm) || /\bquá\s+khổ\b/u.test(rawLower);
  const normVerb = normVi(rawLower
    .replace(/(?<![\p{L}\p{N}])(?:gần|định|khác)(?![\p{L}\p{N}])/gu, '_')
    .replace(/(?<![\p{L}\p{N}])máy(?![\p{L}\p{N}])/gu, 'mayx')
    .replace(/(?<![\p{L}\p{N}])vì(?![\p{L}\p{N}])/gu, 'vix')
    .replace(/(?<![\p{L}\p{N}])(?:thiết\s+bị|công\s+nghệ|kỹ\s+thuật)\s+in\b/gu, '_in_')
    .replace(/\bin\s+(?:nhiệt|laser|phun|kim|3d|ấn|hóa\s+đơn|tem)\b/giu, '_in_')
    .replace(/\bgắn\s+(?:điện\s+thoại|máy|xe|tường|cổng|cho|lên|vào)\b/giu, '_gan_')
    .replace(/(?<![\p{L}\p{N}])(?:hàng|đồ)\s+giá(?![\p{L}\p{N}])/gu, '_hang_gia_tien_').replace(/(?<![\p{L}\p{N}])giá(?![\p{L}\p{N}])(?!\s*(?:sỉ|si|rẻ|re)(?![\p{L}\p{N}]))/gu, '_gia_tien_').replace(/(?<![\p{L}\p{N}])(?:dây|day)\s+(?:đai|dai)(?![\p{L}\p{N}])/gu, 'day_dai_bh').replace(/(?<![\p{L}\p{N}])dính(?![\p{L}\p{N}])/gu, 'dinh_keo'));
  const isPpe3m = /\b(?:bang\s*(?:keo|dinh|dinh_keo)|khau\s*trang|mat\s*na|bao\s*ho|do\s*bao\s*ho|an\s*toan|day_dai_bh|nut\s*tai|chup\s*tai|gang\s*tay|(?:bo|phin|tam|mang)\s*loc|kinh\s+(?:3m|chong)|phim\s*cach\s*nhiet|giay\s*nham|keo\s*3m|mu\s*bao\s*hiem|non\s*bao\s*hiem|(?<!\bdat\s+lam\s+)phu\s*kien\s*3m|logo\s*3m|(?:nhan|thuong)\s*hieu\s*3m)\b/.test(normVerb);
  const cleanVerb = isPpe3m ? normVerb : ((/\b3m\b/.test(rawOrig) && !/\b3M\b/.test(rawOrig)) ? normVerb.replace(/\b3m\b/g, ' _len3m_ ') : normVerb.replace(RE_LEN_3M, (m) => m.replace(/\b3m\b/g, ' _len3m_ ')));
  const noLogoVerb = RE_BRAND.test(cleanVerb) ? cleanVerb : cleanVerb.replace(RE_NO_LOGO, ' _nologo_ ');
  const hasAirSign = /\b(?:cuoc|duong hang khong)\b|(?<![\d.,])\d+(?:[.,]\d+)?\s*(?:kg|kilo|can|cbm|m3|khoi|tan)\b/.test(noLogoVerb);
  const shttInput = (hasAirSign && !RE_BRAND_NO_CH.test(noLogoVerb) && !RE_SHTT_ORDER.test(normVerb))
    ? noLogoVerb.replace(/\b(?:duong|van chuyen|gui|cuoc|di|bay)\s+hang\s+khong\s+chinh\s+hang\b/g, ' _air_ chinh hang')
    : noLogoVerb;
  const brandInput = (!/\b(?:gan|in|dinh|theu|khac|co)\s+(?:nhan hieu|thuong hieu|logo)\b/.test(shttInput) || RE_OWN_LOGO.test(shttInput))
    ? shttInput.replace(ACC_BRAND_RE, '$1 _pk_')
    : shttInput;
  const isShtt = !(RE_SHTT_PREVENTION.test(norm) && !RE_SHTT_ORDER.test(normVerb)) && (
    RE_VI_COUNTERFEIT.test(rawLower) || RE_SHTT_COUNTERFEIT.test(shttInput)
    || ((RE_SHTT_ORDER.test(normVerb) || /\boem\b/.test(normVerb)) && RE_BRAND_NO_CH.test(brandInput))
    || RE_OEM_LOGO.test(shttInput)
    || (RE_NO_AUTH.test(norm) && RE_FAMOUS_OR_3P.test(brandInput))
  );
  if (isShtt) return (isLegal || RE_SHTT_RISK.test(legalNorm)) ? 'legal' : 'shtt-prohibited';
  return isLegal ? 'legal' : null;
}
const RE_FIXED_TOPUP = /\b(nap diem|mua diem|goi diem|goi tra cuu|nap 500k|goi 500|500\.000)\b/;
export const RE_TIER4_COURSE_ONLY = /\b(khoa hoc|khoa dao tao|lop day|dao tao|1 kem 1|1-1|hoc phi|hoc phan|khai giang|xep lich|hoc thu|day hoc|day nghe|day tu nhap|thuc hanh truyen)\b/;
const RE_TIER4 = /\b(khoa hoc|khoa dao tao|lop day|dao tao|1 kem 1|1-1|hoc phi|hoc phan|khai giang|xep lich|hoc thu|tu lam thu tuc|day nghe|day tu nhap|thuc hanh truyen)\b/;
const RE_TIER4_HANDOFF = /\b(xep lich|khai giang|buoi toi|lich hoc|hoc thu|hoa don|vat)\b/;
const RE_TIER4_REGISTER = /\b(dang ky|chot hoc|dong hoc phi|thanh toan|vietqr|chuyen khoan)\b/;

const RE_TIER3_DEAL = /\b(dong y thue|dong y chot|chot dich vu|ky hop dong|hop dong mau|hop dong uy thac|den van phong|gui hop dong)\b/;
const RE_TIER3 = /\b(uy thac|tim nguon tron goi|dich vu tim nguon|tim xuong|gia cong|dat lam[^\n]{0,35}\b(?:cot\s+den|bien\s+hieu|chu\s+noi|bang\s+hieu)\b|theo mau rieng|phi dich vu|phi tim|dam phan ho|dam phan gia|dam phan.*gia|gia re hon|gia tren web|lay mau|kiem tra mau|hoa don do|rfq|tron goi tu a|lam tron goi|thue oz)\b/;
const RE_ESCALATE_N3 = /\b(phuc tap qua|kho qua|so bi lua|lam giup tron goi)\b/;

const RE_TIER2_HANDOFF = /\b(khoa tai khoan|bi khoa|dong bang|khong xac thuc|alipay|tham dinh xuong|kiem tra nha may|factory audit|doc quyen mau ma)\b/;
const RE_TIER2 = /\b(tim.*bang (?:hinh )?anh|hinh anh tren (?:1688|taobao)|tu khoa tieng trung|tieng trung la|dich tu khoa|dau trau|nguon uy tin|xuong uy tin|shop uy tin|loc xuong|tranh bi lua|phan biet.*thuong mai|thuong mai trung gian|dich tu dong|dich trang web|tien ich dat hang|cam nang|tu mua hang|tu tim nguon)\b/;

const RE_TIER1_FREIGHT = /(?:\b(?:cuoc|van chuyen|gia ship|duong bo|duong bien|tieu ngach|fcl|container|ddp|mac ca|giam cuoc|gia dai ly|chiet khau|gom cont)\b|(?<![\d.,])\d+(?:[.,]\d+)?\s*(?:kg|kilo|cbm|m3|khoi|tan)\b)/;
const RE_TIER1_PLATFORM = /\b(san nao|trang nao|1688|taobao|tmall|alibaba|mua si.*o dau|mua le.*o dau|hang hieu.*o dau|xem o dau|xem o san)\b/;
const RE_WEB_GREETING = /^(?:xin chao|chao(?:\s+(?:em|anh|chi|shop|ad|oz|ban))?|hello|hi|alo|tu van(?:\s+giup.*)?|ben minh (?:co|lam) dich vu gi)(?:\s+(?:a|nhe|nha))?$/;

const parseNum = (s) => Number(String(s).replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));

export function parseFreightParams(rawText, allowPhones = DEFAULT_COMPANY_PHONES) {
  const t = normVi(rawText);
  const mTon = /(\d+(?:[.,]\d+)?)\s*tan\b/.exec(t);
  const mKg = /(\d+(?:[.,]\d+)?)\s*(?:kg|kilo|can)\b/.exec(t);
  const mCbm = /(\d+(?:[.,]\d+)?)\s*(?:m3|cbm|khoi)\b/.exec(t);
  const weightKg = mTon ? parseNum(mTon[1]) * 1000 : (mKg ? parseNum(mKg[1]) : null);
  const volumeCbm = mCbm ? parseNum(mCbm[1]) : null;

  const origin = /\bdong hung\b/.test(t) ? 'Đông Hưng' : (/\bbang tuong\b/.test(t) ? 'Bằng Tường' : 'Quảng Châu');
  const dest = /\b(sai gon|tp\s*hcm|tphcm|hcm)\b/.test(t) ? 'TP.HCM' : 'Hà Nội';
  const hasBo = /\bduong bo\b/.test(t);
  const hasBien = /\bduong bien\b/.test(t);
  const mode = hasBo && hasBien ? 'compare' : (hasBien ? 'sea' : 'road');

  const isLargeWeight = weightKg != null && weightKg >= BIEU_CUOC.nguongLoLonKg;
  const isLargeCbm = volumeCbm != null && volumeCbm >= BIEU_CUOC.nguongLoLonCbm;
  const isFcl = /\b(fcl|nguyen cont|nguyen container|container 20|container 40|20ft|40ft)\b/.test(t);
  const isDdp = /\bddp\b|\bbao tron thue\b/.test(t);
  const isDangerous = /\b(hoa chat|nguy hiem|pin lithium|pin nang luong|de chay|tuoi song|bao quan lanh)\b/.test(t);
  const isBargain = /\b(bot gia|giam cuoc|mac ca|gia dai ly|chiet khau)\b/.test(t);

  const itemMatch = /(?:nhập|chuyển|báo\s+giá|lô|hàng|nhap|chuyen|bao\s+gia|lo|hang)\s+(?:\d+(?:[.,]\d+)?\s*(?:kg|tấn|tan|m3|khối|khoi)\s+)?([^\n,;?!]{2,40}?)(?=\s+(?:từ|tu|quảng\s+châu|quang\s+chau|bằng\s+tường|bang\s+tuong|đông\s+hưng|dong\s+hung|trung\s+quốc|trung\s+quoc|về|ve|đi|di|bao\s+nhiêu|bao\s+nhieu|giá|gia|chính\s+ngạch|chinh\s+ngach|mở\s+tờ\s+khai|mo\s+to\s+khai|tờ\s+khai|to\s+khai|gom\s+cont)\b|$)/iu.exec(String(rawText ?? '').normalize('NFC'));
  const rawItem = itemMatch ? itemMatch[1].trim() : null;
  const itemName = rawItem ? (cheSdt(rawItem, { allowPhones }).replace(/\s*\*+$/, '').trim() || null) : null;

  return {
    weightKg, volumeCbm, origin, dest, route: `${origin} - ${dest}`, mode, itemName, isFcl, isDdp, isDangerous, isBargain, isFormal: /\b(?:chinh\s+ngach|to\s+khai|gom\s+cont)\b/.test(t),
    isLargeOrSpecial: isLargeWeight || isLargeCbm || isFcl || isDdp || isDangerous || isBargain,
  };
}

export function lookupFreightRate(params) {
  const isHcm = params.dest === 'TP.HCM';
  if (params.weightKg != null) {
    if (params.weightKg > 0 && params.weightKg < 1) {
      return { kind: 'min', unitPrice: BIEU_CUOC.cuocToiThieu, totalVnd: BIEU_CUOC.cuocToiThieu, tierLabel: '< 1 kg (mức tối thiểu)', evidence: [BIEU_CUOC.cuocToiThieu, params.weightKg] };
    }
    const tier = BIEU_CUOC.bacKg.find((b) => params.weightKg >= b.min && params.weightKg < b.max) || BIEU_CUOC.bacKg.at(-1);
    const unitPrice = isHcm ? tier.hcm : tier.hn;
    const totalVnd = Math.round(params.weightKg * unitPrice);
    return { kind: 'kg', unitPrice, totalVnd, tierLabel: tier.label, evidence: [tier, unitPrice, totalVnd, params.weightKg] };
  }
  if (params.volumeCbm != null) {
    const tier = BIEU_CUOC.bacCbm.find((b) => params.volumeCbm >= b.min && params.volumeCbm < b.max) || BIEU_CUOC.bacCbm.at(-1);
    const unitPrice = isHcm ? tier.hcm : tier.hn;
    const totalVnd = Math.round(params.volumeCbm * unitPrice);
    return { kind: 'cbm', unitPrice, totalVnd, tierLabel: tier.label, evidence: [tier, unitPrice, totalVnd, params.volumeCbm] };
  }
  return { kind: 'general', unitPrice: null, totalVnd: null, tierLabel: null, evidence: [BIEU_CUOC] };
}

export function lookupChineseKeyword(rawText) {
  const t = normVi(rawText);
  return TU_KHOA_NGANH.find((item) => t.includes(item.key)) ?? null;
}

export function extractRfqItem(rawText, allowPhones = DEFAULT_COMPANY_PHONES) {
  const nfc = String(rawText ?? '').normalize('NFC').trim();
  const ascii = nfc.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const m = /\b(?:tim xuong gia cong|tim xuong|gia cong|dat lam|tim nguon|lo hang|lo|uy thac nhap|uy thac)\s+(?:san xuat\s+)?(.+?)(?=\s*(?:so luong|theo mau|gui toi|so anh|so chi|so dt|sdt|dien thoai|0\d{8}|,|$))/i.exec(ascii);
  const start = m ? m.index + m[0].indexOf(m[1]) : 0;
  const end = m ? start + m[1].length : Math.min(nfc.length, 80);
  const rawProd = nfc.slice(start, end).replace(/^(?:lô này|lô hàng|lo nay|lo hang)\s+/i, '').trim().slice(0, 80);
  const productName = cheSdt(rawProd, { allowPhones }).replace(/[\s,;-]*\*+\s*$/, '').trim() || 'Lô hàng ủy thác';
  const qtyM = /(\d+(?:[.,]\d+)?)\s*(?:cai|chiec|bo|sp|san pham|kg|tan)\b/i.exec(ascii);
  const qty = qtyM ? nfc.slice(qtyM.index, qtyM.index + qtyM[0].length) : null;
  const mon = cheSdt(qty ? `${productName} (${qty})` : productName, { allowPhones });
  return { productName, qty, mon };
}

export function routeCskh(turn, ctx) {
  const raw = String(turn?.text || turn?.caption || '');
  const t = normVi(raw);
  const session = ctx?.session?.get?.() ?? {};
  const allowPhones = ctx?.companyPhones?.size ? ctx.companyPhones : (turn?.companyPhones?.size ? turn.companyPhones : DEFAULT_COMPANY_PHONES);

  if (!t) return (turn?.photoUrl && session.cskhActive) ? { tier: 2, intent: 'photo-guide', params: {} } : null;
  if (RE_PROHIBITED.test(t)) return { tier: 0, intent: 'prohibited', params: {} };
  const special = classifySpecialXnk(t, raw);
  if (special === 'shtt-prohibited') return { tier: 0, intent: 'shtt-prohibited', params: {} };
  if (special === 'legal' && !RE_TIER4_COURSE_ONLY.test(t)) return null;

  const hasTier4 = RE_TIER4.test(t) || /\bday hoc\b/.test(t);
  const hasFreight = RE_TIER1_FREIGHT.test(t) && /\b(cuoc|van chuyen|gia|bao gia)\b/.test(t);
  if (hasTier4 && hasFreight) return { tier: 1, intent: 'multi-1-4', multiTier: ['nac1', 'nac4'], params: parseFreightParams(raw, allowPhones) };

  if (RE_FIXED_TOPUP.test(t)) return { tier: 4, intent: 'nap-diem', wantsHandoff: RE_TIER4_HANDOFF.test(t), params: {} };
  if (hasTier4) return { tier: 4, intent: 'khoa-hoc', wantsHandoff: RE_TIER4_HANDOFF.test(t), wantsRegister: RE_TIER4_REGISTER.test(t), params: {} };
  if (RE_TIER3_DEAL.test(t) || (session.cskhTier === 3 && (/\b(dong y|chot|ok|gui hop dong)\b/.test(t) || Boolean(extractPhone(raw, allowPhones))))) {
    return { tier: 3, intent: 'chot-uy-thac', params: extractRfqItem(raw, allowPhones) };
  }
  if (RE_TIER3.test(t) || (session.cskhTier === 2 && RE_ESCALATE_N3.test(t))) {
    const hasPhone = Boolean(extractPhone(raw, allowPhones));
    const isInfoOnly = /\b(quy trinh|phi dich vu|cam ket|lay mau|hoa don)\b/.test(t);
    if (hasPhone && !isInfoOnly) return { tier: 3, intent: 'chot-uy-thac', params: extractRfqItem(raw, allowPhones) };
    const isRfq = /\b(so luong|gia cong|dat lam[^\n]{0,35}\b(?:cot\s+den|bien\s+hieu|chu\s+noi|bang\s+hieu)\b|theo mau|can tim xuong)\b/.test(t) && !isInfoOnly;
    return { tier: 3, intent: isRfq ? 'rfq' : 'tu-van', params: extractRfqItem(raw, allowPhones) };
  }
  if (RE_TIER2_HANDOFF.test(t)) return { tier: 2, intent: 'handoff', params: {} };
  if (RE_TIER2.test(t)) return { tier: 2, intent: 'huong-dan', params: { keyword: lookupChineseKeyword(raw) } };
  if (turn?.photoUrl && /\b(tim|xuong|nguon|1688|taobao|cuoc)\b/.test(t)) return { tier: 2, intent: 'photo-guide', params: {} };
  if (RE_TIER1_FREIGHT.test(t) || RE_TIER1_PLATFORM.test(t)) {
    return { tier: 1, intent: RE_TIER1_FREIGHT.test(t) ? 'bao-cuoc' : 'link-san', params: parseFreightParams(raw, allowPhones) };
  }
  const isWebChat = turn?.channel === 'web-chat' || String(turn?.chatId || '').startsWith('web:');
  if (isWebChat && !session.hoSo?.moTa && RE_WEB_GREETING.test(t.trim())) return { tier: 0, intent: 'web-greeting', params: {} };
  return null;
}
