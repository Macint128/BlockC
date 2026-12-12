import base64
import unittest
from prepare_source import decode_source


class PrepareSourceTests(unittest.TestCase):
    def test_c_source_decodes_as_data_not_commands(self):
        source = b'int main(void) { return 0; } // $(touch /tmp/never)\n'
        self.assertEqual(decode_source(base64.b64encode(source).decode()), source)

    def test_rejects_invalid_and_empty_sources(self):
        for encoded in ('***', 'Cg==\n', '', 'AA==', '/w==', 'A' * 65540):
            with self.subTest(encoded=encoded[:20]), self.assertRaises(ValueError):
                decode_source(encoded)

    def test_size_limit(self):
        self.assertEqual(len(decode_source(base64.b64encode(b'a' * 49152).decode())), 49152)
        with self.assertRaises(ValueError):
            decode_source(base64.b64encode(b'a' * 49153).decode())


if __name__ == '__main__':
    unittest.main()
