import unittest
from backend.database.db import supports_cyrillic_trigrams
class Connection:
 def __init__(self,value):self.value=value
 async def scalar(self,query):return self.value
class CyrillicSearchTests(unittest.IsolatedAsyncioTestCase):
 async def test_c_locale_must_use_fallback(self):self.assertFalse(await supports_cyrillic_trigrams(Connection(0)))
 async def test_working_cyrillic_index_can_be_used(self):self.assertTrue(await supports_cyrillic_trigrams(Connection(.7)))
if __name__=='__main__':unittest.main()
