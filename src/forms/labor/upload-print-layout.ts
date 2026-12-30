// 由 scripts/generate-labor-upload-template.py 產生；座標依原始 PDF，移除「、藥品、醫材」後重排的段落同步位移。
export const LABOR_UPLOAD_PRINT_TEXT = [
  {
    "key": "profile.name",
    "x": 118.1,
    "y": 142.22,
    "width": 83.9
  },
  {
    "key": "hospital.name",
    "x": 230.1,
    "y": 142.22,
    "width": 139.9
  },
  {
    "key": "labor.uploadFromY",
    "x": 118.1,
    "y": 178.22,
    "width": 20.9
  },
  {
    "key": "labor.uploadFromM",
    "x": 153.0,
    "y": 178.22,
    "width": 21.0
  },
  {
    "key": "labor.uploadFromD",
    "x": 188.1,
    "y": 178.22,
    "width": 21.0
  },
  {
    "key": "labor.uploadYears",
    "x": 331.8,
    "y": 178.22,
    "width": 20.8
  },
  {
    "key": "labor.uploadUseYears",
    "x": 189.67,
    "y": 286.2,
    "width": 20.9
  },
  {
    "key": "hospital.name",
    "x": 90.02,
    "y": 567.67,
    "width": 140.0
  },
  {
    "key": "profile.birthY",
    "x": 349.2,
    "y": 623.71,
    "width": 20.9
  },
  {
    "key": "profile.birthM",
    "x": 384.1,
    "y": 623.71,
    "width": 20.9
  },
  {
    "key": "profile.birthD",
    "x": 419.1,
    "y": 623.71,
    "width": 20.9
  },
  {
    "key": "profile.idNo",
    "x": 322.0,
    "y": 651.7,
    "width": 178.0
  },
  {
    "key": "labor.uploadRepresentativeName",
    "x": 322.0,
    "y": 679.78,
    "width": 65.0
  },
  {
    "key": "labor.uploadRepresentativeIdNo",
    "x": 322.0,
    "y": 707.74,
    "width": 178.0
  },
  {
    "key": "labor.uploadSignedY",
    "x": 266.0,
    "y": 763.78,
    "width": 56.0
  },
  {
    "key": "labor.uploadSignedM",
    "x": 343.0,
    "y": 763.78,
    "width": 42.0
  },
  {
    "key": "labor.uploadSignedD",
    "x": 406.0,
    "y": 763.78,
    "width": 42.0
  }
] as const;
export const LABOR_UPLOAD_PRINT_CHECKS = [
  {
    "key": "labor.uploadYearsMode",
    "value": "seven",
    "x": 258.2,
    "y": 178.22
  },
  {
    "key": "labor.uploadYearsMode",
    "value": "custom",
    "x": 317.7,
    "y": 178.22
  },
  {
    "key": "labor.uploadUseMode",
    "value": "permanent",
    "x": 118.48,
    "y": 286.2
  },
  {
    "key": "labor.uploadUseMode",
    "value": "custom",
    "x": 175.33,
    "y": 286.2
  },
  {
    "key": "labor.uploadCloud",
    "value": "1",
    "x": 329.66,
    "y": 322.2
  }
] as const;
