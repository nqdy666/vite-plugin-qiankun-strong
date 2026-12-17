# 避免发布，修改直接调试

if [[ -z $1 ]]; then
  echo "Enter TargetDir: "
  read -r TargetDir
else
  TargetDir=$1
fi

echo taget: $TargetDir/node_modules/vite-plugin-qiankun-strong
npm run build
rm -rf $TargetDir/node_modules/vite-plugin-qiankun-strong/*
# cp -rf dist/* $TargetDir/node_modules/vite-plugin-qiankun-strong/dist/
# cp -rf es/* $TargetDir/node_modules/vite-plugin-qiankun-strong/es/
# cp -rf package.json $TargetDir/node_modules/vite-plugin-qiankun-strong/package.json
cp -rf `ls | grep -v node_modules | xargs` $TargetDir/node_modules/vite-plugin-qiankun-strong/

echo "$TargetDir update success..."
