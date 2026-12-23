// "SHELF_TV=1" builds the TV app: same shelf, made for a remote and a big screen
module.exports = ({ config }) => process.env.SHELF_TV ? {
  ...config,
  name: 'Cartridge Shelf TV',
  orientation: 'landscape',
  android: { ...config.android, package: 'com.josh.cartridgeshelf.tv' },
  plugins: [...config.plugins, './plugins/with-tv'],
} : config;
