/**
 * 图片信息与隐私 —— 工具私有配置
 */
module.exports = {
  /** 读文件上限（字节）：超过这个体积仍可处理，但解析元数据会慢，提示用户 */
  warnSize: 20 * 1024 * 1024,

  /** 不支持无损清除时，重新编码的质量与尺寸上限 */
  reencodeQuality: 0.92,
  reencodeMaxSide: 4096,
  reencodeMaxPixels: 4096 * 4096,

  /** 支持无损清除元数据的格式 */
  losslessExts: ['jpg', 'jpeg', 'png']
}
