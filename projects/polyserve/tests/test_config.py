import json, sys, unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from polyserve.config import load_config, rel
from polyserve.backends import make_backend, DaotiBackend, LlamaBackend, StrataBackend

class TestConfig(unittest.TestCase):
    def test_config_models(self):
        cfg = load_config(str(ROOT / 'config' / 'models.json'))
        self.assertEqual(cfg['server']['port'], 8090)
        self.assertEqual(cfg['server']['max_loaded'], 1)
        self.assertIn('qwen4-35b-a3b-compact', cfg['models'])
        self.assertIn('inkling-2-mini-sq-10', cfg['models'])
        self.assertIn('zhenyi-mingli-27b', cfg['models'])
        self.assertIn('daoti-v53', cfg['models'])
        self.assertTrue(str(rel('runtime/llama.cpp/llama-server.exe')).endswith('llama-server.exe'))

    def test_backend_types(self):
        cfg = load_config(str(ROOT / 'config' / 'models.json'))
        kinds = {mid: make_backend(mid, m, cfg['server']).kind for mid, m in cfg['models'].items()}
        self.assertEqual(kinds['qwen4-35b-a3b-compact'], 'strata-engine')
        self.assertEqual(kinds['inkling-2-mini-sq-10'], 'strata-engine')
        self.assertEqual(kinds['zhenyi-mingli-27b'], 'llama.cpp')
        self.assertEqual(kinds['daoti-v53'], 'daoti-symbolic')

    def test_bundles_present_locally(self):
        cfg = load_config(str(ROOT / 'config' / 'models.json'))
        self.assertTrue(rel(cfg['models']['zhenyi-mingli-27b']['model']).exists(), 'zhenyi gguf missing')
        self.assertTrue(rel('runtime/llama.cpp/llama-server.exe').exists(), 'llama-server missing')
        self.assertTrue(rel(cfg['models']['daoti-v53']['weights']).exists(), 'daoti weights missing')

if __name__ == '__main__':
    unittest.main()
