// 與 V2 app.py Config.DEFAULT_PARAMS 及 /api/getConfig 鍵名完全一致
const DEFAULT_PARAMS = {
  // 版面/辨識
  MAX_QUESTIONS: 60,
  OPTIONS: ['A', 'B', 'C', 'D'],
  TARGET_WIDTH: 2000,
  PERSP_W: 2828,
  PERSP_H: 2034,
  PAD: 60,
  PIXEL_THRESHOLD: 200,
  BINARY_C: 11,
  ANCHOR_THRESH: 200,
  ANCHOR_MIN: 80,
  ANCHOR_STEP: 30,
  ROI_LEFT: 0.10,
  EXPECTED_ANCHORS: 27,
  READ_ROWS: 25,
  // 基本資料區（校正）
  INFO_X_START: 245,
  INFO_GAP: 111,
  INFO_Y_ADJ: 8,
  INFO_BOX_SIZE: 29,
  INFO_COUNT_GRADE: 16,
  INFO_COUNT_CLASS1: 16,
  INFO_COUNT_CLASS2: 5,
  INFO_COUNT_SEAT1: 16,
  INFO_COUNT_SEAT2: 16,
  // 答案區（校正）
  L_OFFSET: 242,
  M_OFFSET: 883,
  R_OFFSET: 1537,
  ANS_GAP: 117,
  ANS_BOX_SIZE: 26,
  ANS_Y_ADJ: 6,
  SHOW_PIXEL_SCORE: false,
  BASIC_INFO_MODE: 'direct',
  // 左側定位點 / 絕對座標（校正）
  USE_LEFT_ANCHORS: true,
  ABS_ANCHOR_X: 34,
  ABS_ROW_Y0: 283.0,
  ABS_ROW_GAP: 86,
  ABS_ROW_YS: [284.0, 410.0, 533.0, 659.0, 784.0, 964.0, 1049.0, 1135.0, 1220.0, 1304.0, 1394.0, 1480.0, 1565.0, 1650.0, 1737.0, 1825.0, 1912.0, 1997.0, 2084.0, 2168.0, 2258.0, 2343.0, 2429.0, 2515.0, 2601.0],
  GRADE_IDX_MAP: {
    '0': '1', '1': '2', '2': '3', '3': '4', '4': '5', '5': '6', '6': '7', '7': '8',
    '8': '9', '9': '10', '10': '11', '11': '12', '12': '13', '13': '14', '14': '15', '15': '16'
  },
  // 其他（非校正）
  autoDeductionEnabled: true,
  autoDeductionScore: 5,
  saveMarkedImages: true
};

const CONFIG_LABELS = {
  // 答案區
  L_OFFSET: '答案區：第 1 欄起始 X（第 1～20 題）',
  M_OFFSET: '答案區：第 2 欄起始 X（第 21～40 題）',
  R_OFFSET: '答案區：第 3 欄起始 X（第 41～60 題）',
  ANS_GAP: '答案區：選項間距（A～D）',
  ANS_BOX_SIZE: '答案區：答案框大小',
  ANS_Y_ADJ: '答案區：Y 軸微調',
  // 基本資料區
  INFO_X_START: '基本資料：起始 X',
  INFO_GAP: '基本資料：格子水平間距',
  INFO_Y_ADJ: '基本資料：Y 軸微調',
  INFO_BOX_SIZE: '基本資料：框大小',
  INFO_COUNT_GRADE: '基本資料：年級格數',
  INFO_COUNT_CLASS1: '基本資料：班級(十位)格數',
  INFO_COUNT_CLASS2: '基本資料：班級(個位)格數',
  INFO_COUNT_SEAT1: '基本資料：座號(十位)格數',
  INFO_COUNT_SEAT2: '基本資料：座號(個位)格數',
  // 辨識
  PIXEL_THRESHOLD: '辨識：作答像素門檻',
  SHOW_PIXEL_SCORE: '辨識：顯示像素分數',
  BASIC_INFO_MODE: '辨識：基本資料模式',
  // 定位
  USE_LEFT_ANCHORS: '定位：啟用左側定位點',
  ABS_ANCHOR_X: '定位：絕對座標 X',
  ABS_ROW_Y0: '定位：第一列 Y（絕對座標）',
  ABS_ROW_GAP: '定位：列間距（絕對座標）',
  ABS_ROW_YS: '定位：各列 Y 清單（逗號分隔）'
};

if (typeof self !== 'undefined') {
  self.DEFAULT_PARAMS = DEFAULT_PARAMS;
  self.CONFIG_LABELS = CONFIG_LABELS;
}